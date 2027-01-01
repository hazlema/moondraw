import {execFile} from 'node:child_process'
import {constants} from 'node:fs'
import {access,mkdir,mkdtemp,readFile,rm,stat,writeFile} from 'node:fs/promises'
import {homedir,tmpdir} from 'node:os'
import {delimiter,dirname,isAbsolute,join,resolve} from 'node:path'
import {validModel} from './src/provider-options.js'

export const pngHeader='data:image/png;base64,'
const baseEfforts=['low','medium','high','xhigh']
const codexEfforts=['none','minimal',...baseEfforts,'max','ultra','persistent']
const definitions=[
  {id:'codex',name:'Codex',efforts:baseEfforts,fast:true},
  {id:'claude',name:'Claude Code',models:['opus','sonnet','haiku','fable'],efforts:[...baseEfforts,'max'],fast:true},
  {id:'gemini',name:'Gemini CLI',models:['auto','pro','flash','flash-lite']},
  {id:'opencode',name:'OpenCode',efforts:['minimal',...baseEfforts,'max']},
  {id:'cursor',name:'Cursor Agent',command:'cursor-agent',images:false}
]

// Resolve the bridge's PATH, not the browser's machine or the temporary
// drawing directory. An explicit override must succeed on its own.
export async function executable(command,env) {
  const explicit=isAbsolute(command) || dirname(command)!=='.' || command.includes('/')
  const dirs=explicit?['']:(env.PATH??env.Path??'').split(delimiter).filter(Boolean)
  const extensions=process.platform==='win32' && !/\.exe$/i.test(command)?['.exe']:['']
  for (const dir of dirs) for (const ext of extensions) {
    const path=resolve(dir,command+ext)
    try {
      await access(path,constants.X_OK)
      if ((await stat(path)).isFile()) return path
    } catch {}
  }
}

async function cachedJSON(path) {
  try {return JSON.parse(await readFile(path,'utf8'))} catch {return null}
}

async function codexModels(home,env) {
  const data=await cachedJSON(join(env.CODEX_HOME || join(home,'.codex'),'models_cache.json'))
  if (!Array.isArray(data?.models)) return []
  return data.models.filter(m=>validModel(m?.slug) && (!m.visibility || m.visibility==='list')).map(m=>{
    const model={id:m.slug}
    if (Array.isArray(m.supported_reasoning_levels))
      model.efforts=m.supported_reasoning_levels.map(l=>l?.effort).filter(e=>codexEfforts.includes(e))
    const speeds=m.additional_speed_tiers,tiers=m.service_tiers
    if (Array.isArray(speeds) || Array.isArray(tiers))
      model.fast=Array.isArray(speeds) && speeds.includes('fast') ||
        Array.isArray(tiers) && tiers.some(t=>t?.id==='priority' || t?.id==='fast')
    if (Array.isArray(m.input_modalities)) model.images=m.input_modalities.includes('image')
    return model
  })
}

async function openCodeModels(home,env) {
  const data=await cachedJSON(join(env.XDG_STATE_HOME || join(home,'.local','state'),'opencode','model.json'))
  const ids=new Set()
  for (const group of [data?.favorite,data?.recent]) {
    if (!Array.isArray(group)) continue
    for (const m of group) if (validModel(m?.providerID) && validModel(m?.modelID)) ids.add(m.providerID+'/'+m.modelID)
  }
  return [...ids].filter(validModel).map(id=>({id}))
}

export async function discoverProviders(env=process.env) {
  const home=env.HOME || env.USERPROFILE || homedir()
  return (await Promise.all(definitions.map(async ({id,name,command=id,models=[],efforts=[],fast=false,images=true})=>{
    const bin=await executable(env['MOONDRAW_'+id.toUpperCase()+'_BIN'] || command,env)
    if (!bin) return null
    if (id==='claude' && /^(1|true)$/i.test(env.CLAUDE_CODE_DISABLE_FAST_MODE)) fast=false
    const choices=id==='codex'?await codexModels(home,env):
      id==='opencode'?await openCodeModels(home,env):models.map(id=>({id}))
    return {bin,id,name,efforts,fast,images,models:choices}
  }))).filter(Boolean)
}

export function publicProviders(providers) {
  return providers.map(({bin,...options})=>options)
}

export class DrawingError extends Error {}

async function writeConfig(dir,folder,file,config) {
  const path=join(dir,folder)
  await mkdir(path,{mode:0o700})
  await writeFile(join(path,file),JSON.stringify(config),{flag:'wx',mode:0o600})
}

function eventText(output,id) {
  const parts=[]
  for (const line of output.trim().split('\n')) {
    if (!line.trim()) continue
    const event=JSON.parse(line)
    if (event.type==='error' || event.is_error) throw Error()
    if (id==='claude' && event.type==='result') return event.result
    if (id==='opencode' && event.type==='text') parts.push(event.part.text)
  }
  return parts.join('')
}

async function invocation({brief,png,model,effort,fast=false},{id,dir,env}) {
  const args=[]
  let input='Return the requested static SVG as text. Do not run tools, read files or write files.\n'+brief
  let decode=text=>text
  if (png && id!=='claude')
    await writeFile(join(dir,'selection.png'),Buffer.from(png.slice(pngHeader.length),'base64'),{flag:'wx',mode:0o600})
  switch (id) {
    case 'codex':
      args.push('exec','--ephemeral','--skip-git-repo-check','--sandbox','read-only','--ignore-user-config',
        '--no-subagents','--no-read-memories','--web-search','disabled','--disable','shell_tool','--disable','apps',
        '--disable','plugins','--disable','hooks','--disable','image_generation','--color','never')
      if (fast) args.push('--service-tier','fast')
      if (png) args.push('--image','selection.png')
      break
    case 'claude':
      args.push('--print','--tools','','--strict-mcp-config','--no-session-persistence','--disable-slash-commands',
        '--permission-mode','dontAsk','--setting-sources','','--settings',JSON.stringify({disableAllHooks:true,fastMode:fast}))
      if (png) {
        args.push('--input-format','stream-json','--output-format','stream-json','--verbose')
        input=JSON.stringify({type:'user',message:{role:'user',content:[
          {type:'image',source:{type:'base64',media_type:'image/png',data:png.slice(pngHeader.length)}},
          {type:'text',text:input}
        ]}})+'\n'
        decode=text=>eventText(text,id)
      } else args.push('--output-format','text')
      break
    case 'gemini':
      // Keep the process that owns the request attached to our abort signal.
      env.GEMINI_CLI_NO_RELAUNCH='1'
      await writeConfig(dir,'.gemini','settings.json',{
        tools:{core:['none'],enableHooks:false,discoveryCommand:''},context:{fileName:'MOONDRAW_NO_CONTEXT.md'},
        experimental:{codebaseInvestigatorSettings:{enabled:false}}
      })
      args.push('--output-format','json','--approval-mode','default','--extensions','none','--allowed-mcp-server-names','moondraw-none')
      // The CLI expands @file even in piped prompts. Only our own attachment
      // is a file reference. Treat addresses and SVG text as literal input.
      input=input.replaceAll('@','\\@')+(png?'\n@selection.png':'')
      decode=text=>JSON.parse(text).response
      break
    case 'opencode':
      // An explicit title avoids a second model call to name the session.
      args.push('run','--pure','--format','json','--title','MoonDraw')
      if (png) args.push('--file','selection.png')
      Object.assign(env,{XDG_CONFIG_HOME:dir,OPENCODE_DISABLE_AUTOUPDATE:'1',OPENCODE_DISABLE_CLAUDE_CODE:'1',
        OPENCODE_DISABLE_EXTERNAL_SKILLS:'1',OPENCODE_DISABLE_PROJECT_CONFIG:'1',
        OPENCODE_CONFIG_CONTENT:JSON.stringify({permission:{'*':'deny'},share:'disabled',autoupdate:false})})
      delete env.OPENCODE_CONFIG
      delete env.OPENCODE_CONFIG_DIR
      decode=text=>eventText(text,id)
      break
    case 'cursor':
      args.push('--print','--output-format','json')
      await writeConfig(dir,'.cursor','cli.json',{channel:'static',permissions:{allow:[],deny:['Shell(*)','Read(**)','Write(**)']}})
      Object.assign(env,{CURSOR_CONFIG_DIR:join(dir,'.cursor'),CURSOR_DATA_DIR:join(dir,'.cursor')})
      decode=text=>{
        const result=JSON.parse(text)
        if (!result.is_error) return result.result
      }
      break
    default:throw new DrawingError('Choose an installed provider in Agent settings.')
  }
  if (model) args.push('--model',model)
  if (effort) args.push(id==='opencode'?'--variant':'--effort',effort)
  if (id==='codex') args.push('-')
  return {args,input,decode}
}

export async function cliDrawing(request,{signal,bin,env=process.env}) {
  const {provider:id='codex'}=request
  const {name}=definitions.find(d=>d.id===id)
  const dir=await mkdtemp(join(tmpdir(),'moondraw-'))
  try {
    const childEnv={...env,NO_COLOR:'1'}
    const {args,input,decode}=await invocation(request,{id,dir,env:childEnv})
    return await new Promise((resolve,reject)=>{
      const child=execFile(bin,args,{cwd:dir,env:childEnv,signal,timeout:240000,maxBuffer:4*1024*1024,windowsHide:true},(err,out)=>{
        if (!err) {
          try {
            const result=decode(out)?.trim()
            if (result) return resolve(result)
          } catch {}
        }
        if (err?.code==='ENOENT') reject(new DrawingError(name+' was not found. Refresh Agent settings.'))
        else if (err?.killed || signal?.aborted) reject(new DrawingError('The drawing request stopped or timed out.'))
        else reject(new DrawingError(name+' did not return a drawing. Check the CLI login and model settings.'))
      })
      child.stdin.on('error',()=>{})
      child.stdin.end(input)
    })
  } finally {await rm(dir,{recursive:true,force:true})}
}

// Preserve the original standalone bridge entry point.
export function codexDrawing(request,options={}) {
  return cliDrawing({...request,provider:'codex'},{bin:process.env.MOONDRAW_CODEX_BIN || 'codex',...options})
}
