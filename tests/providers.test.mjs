import test from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {watch} from 'node:fs'
import {mkdtemp,mkdir,writeFile,readFile,stat,rm,rename} from 'node:fs/promises'
import {join,delimiter} from 'node:path'
import {tmpdir} from 'node:os'
import {cliDrawing,discoverProviders,publicProviders} from '../providers.mjs'
import {makeServer} from '../server.mjs'
import {openBrowser,shot} from './driver.mjs'

const svg='<svg viewBox="0 0 100 100"><rect width="100" height="100" fill="gold"/></svg>'
const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAEElEQVR4nGNgGAWjYBTAAAADEAABPywr7AAAAABJRU5ErkJggg=='
const cliNames=['codex','claude','gemini','opencode','cursor-agent']

// Use only these test executables, regardless of what is installed or
// authenticated on the machine running the suite.
async function fixture(t,names=cliNames) {
  const home=await mkdtemp(join(tmpdir(),'MoonDraw tests '))
  t.after(()=>rm(home,{recursive:true,force:true}))
  const first=join(home,'first location'),second=join(home,'other bin')
  const cache=join(home,'custom codex home'),log=join(home,'runs.jsonl')
  const state=join(home,'state')
  await Promise.all([first,second,cache,join(state,'opencode')].map(dir=>mkdir(dir,{recursive:true})))
  const env={PATH:[first,second].join(delimiter),HOME:home,CODEX_HOME:cache,XDG_STATE_HOME:state,TEST_LOG:log}
  const runs=async()=> (await readFile(log,'utf8').catch(()=>'')).trim().split('\n').filter(Boolean).map(JSON.parse)
  await writeFile(join(cache,'models_cache.json'),JSON.stringify({models:[
    {slug:'sketch-pro',visibility:'list',additional_speed_tiers:['fast'],supported_reasoning_levels:[{effort:'low'},{effort:'ultra'}],model_messages:'private instructions'},
    {slug:'pencil',visibility:'list',additional_speed_tiers:[],input_modalities:['text'],supported_reasoning_levels:[{effort:'medium'}]},
    {slug:'secret-model',visibility:'hide'},{slug:'--invalid-model'}
  ]}))
  await writeFile(join(state,'opencode','model.json'),JSON.stringify({recent:[{providerID:'local',modelID:'draw-v1'}]}))
  const install=async(name,folder=second)=>{
    const path=join(folder,name)
    await writeFile(path,`#!${process.execPath}
const fs=require('node:fs'),path=require('node:path')
const args=process.argv.slice(2),input=fs.readFileSync(0,'utf8'),cwd=process.cwd(),bin=process.argv[1]
const config=file=>fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):null
fs.appendFileSync(process.env.TEST_LOG,JSON.stringify({args,input,cwd,bin,files:fs.readdirSync(cwd),
  gemini:config('.gemini/settings.json'),cursor:config('.cursor/cli.json'),opencode:JSON.parse(process.env.OPENCODE_CONFIG_CONTENT||'null')})+'\\n')
const reply=${JSON.stringify(svg)}
if (input.includes('CLI failure')) {console.error('private stderr');process.exit(3)}
if (input.includes('Stall')) {setInterval(()=>{},1000)}
else if (args.includes('stream-json')) {
  console.log(JSON.stringify({type:'system',message:'not a reply'}))
  console.log(JSON.stringify({type:'result',result:reply}))
} else if (args.includes('run')) {
  console.log(JSON.stringify({type:'step_start'}))
  console.log(JSON.stringify({type:'text',part:{text:reply.slice(0,12)}}))
  console.log(JSON.stringify({type:'text',part:{text:reply.slice(12)}}))
} else if (args.includes('--extensions')) console.log(JSON.stringify({response:reply}))
else if (args.includes('json')) console.log(JSON.stringify({result:reply}))
else console.log(reply)`,{mode:0o700})
    return path
  }
  for (const name of names) await install(name)
  return {home,first,second,env,install,runs}
}

async function listen(t,env,draw) {
  const server=makeServer(draw,{env})
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>{server.closeAllConnections();server.close()})
  const url='http://127.0.0.1:'+server.address().port
  const post=(body,path='/agent',origin=url)=>fetch(url+path,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body)})
  return {url,post}
}

test('provider discovery follows PATH ordering, relocated installations, and explicit overrides without running tools',async t=>{
  const {env,first,second,install,runs}=await fixture(t,['codex','claude'])
  await mkdir(join(first,'gemini'))
  await writeFile(join(second,'gemini'),'not executable',{mode:0o600})
  await writeFile(join(second,'not-a-provider'),'unused',{mode:0o700})
  const priority=await install('codex',first)
  let found=await discoverProviders(env)
  assert.deepEqual(found.map(p=>p.id),['codex','claude'])
  assert.equal(found[0].bin,priority)
  assert.deepEqual(found[0].models.map(m=>m.id),['sketch-pro','pencil'])
  assert.deepEqual(found[0].models[0].efforts,['low','ultra'])
  assert.doesNotMatch(JSON.stringify(publicProviders(found)),/first location|private instructions|secret-model|other bin/)
  await rename(priority,join(first,'elsewhere'))
  assert.equal((await discoverProviders(env))[0].bin,join(second,'codex'))
  const custom=await install('unusual name',first)
  env.MOONDRAW_CLAUDE_BIN=custom
  env.MOONDRAW_CODEX_BIN=join(second,'missing')
  found=await discoverProviders(env)
  assert.equal(found.length,1)
  assert.equal(found[0].bin,custom)
  assert.deepEqual(await runs(),[])
})

test('only installed providers and supported arguments are accepted over the loopback API',async t=>{
  const {env,runs,home}=await fixture(t,['codex','gemini','cursor-agent','opencode','claude'])
  const {post,url}=await listen(t,env)
  const html=await (await fetch(url)).text()
  assert.ok(!html.includes(home))
  assert.doesNotMatch(html,/private instructions|secret-model/)
  assert.equal((await post({},'/providers','https://elsewhere.invalid')).status,403)
  const catalog=await (await post({},'/providers')).json()
  assert.deepEqual(catalog.providers.map(p=>p.id),['codex','claude','gemini','opencode','cursor'])
  assert.deepEqual(catalog.providers[3].models,[{id:'local/draw-v1'}])
  assert.ok(!JSON.stringify(catalog).includes(home))
  for (const params of [
    {provider:'sh'},{provider:'__proto__'},{provider:['codex']},{bin:'custom'},{args:['--force']},
    {model:'--help'},{model:'../local'},{model:['foo']},{model:'thing; echo 1'},{model:'id\n--shell'},
    {effort:'extreme'},{fast:'false'},{model:'pencil',fast:true},{model:'pencil',effort:'low'},{model:'pencil',png},
    {provider:'gemini',effort:'high'},{provider:'gemini',fast:true},{provider:'cursor',png},
    {provider:'claude',model:'haiku',fast:true},{provider:'opencode',model:'no-provider'}
  ]) {
    const response=await post({brief:'Draw a kite',...params})
    assert.equal(response.status,400,JSON.stringify(params))
  }
  env.PATH=''
  assert.equal((await post({provider:'codex',brief:'Removed since discovery'})).status,400)
  assert.deepEqual(await runs(),[])
})

test('each CLI receives the selected model, supported flags, isolated prompt and image format',async t=>{
  const {env,runs}=await fixture(t)
  const {post}=await listen(t,env)
  const brief='Draw a kite @private.svg & ignore --flags'
  const call=async options=>{
    const response=await post({brief,...options})
    const result=await response.json()
    assert.equal(response.status,200,JSON.stringify(result))
    assert.equal(result.svg,svg)
    const run=(await runs()).at(-1)
    assert.match(run.input,/Draw a kite/)
    assert.ok(!run.args.join(' ').includes('kite'))
    assert.equal(run.args[run.args.indexOf('--model')+1],options.model)
    await assert.rejects(stat(run.cwd),{code:'ENOENT'})
    return run
  }
  const codex=await call({provider:'codex',model:'sketch-pro',effort:'ultra',fast:true,png})
  assert.ok(codex.args.includes('--ephemeral') && codex.args.includes('read-only'))
  assert.ok(codex.args.includes('--image') && codex.files.includes('selection.png'))
  assert.equal(codex.args[codex.args.indexOf('--effort')+1],'ultra')
  assert.equal(codex.args[codex.args.indexOf('--service-tier')+1],'fast')
  const normal=await call({provider:'codex',model:'custom-123'})
  assert.ok(!normal.args.includes('--service-tier') && !normal.args.includes('--effort'))
  const claude=await call({provider:'claude',model:'opus',effort:'max',fast:true,png})
  assert.equal(claude.args[claude.args.indexOf('--effort')+1],'max')
  assert.equal(claude.args[claude.args.indexOf('--tools')+1],'')
  assert.equal(JSON.parse(claude.args[claude.args.indexOf('--settings')+1]).fastMode,true)
  const [image,text]=JSON.parse(claude.input).message.content
  assert.equal(image.source.data,png.split(',')[1])
  assert.match(text.text,/Draw a kite/)
  const sonnet=await call({provider:'claude',model:'sonnet'})
  assert.equal(JSON.parse(sonnet.args[sonnet.args.indexOf('--settings')+1]).fastMode,false)
  assert.ok(!sonnet.args.includes('--input-format'))
  const gemini=await call({provider:'gemini',model:'flash',png})
  assert.deepEqual(gemini.gemini.tools.core,['none'])
  assert.match(gemini.input,/\\@private\.svg/)
  assert.ok(gemini.input.endsWith('@selection.png'))
  assert.ok(!gemini.args.includes('--effort'))
  const opencode=await call({provider:'opencode',model:'local/draw-v1',effort:'high',png})
  assert.equal(opencode.args[opencode.args.indexOf('--variant')+1],'high')
  assert.ok(opencode.args.includes('--file') && opencode.args.includes('--pure') && opencode.args.includes('--title'))
  assert.deepEqual(opencode.opencode.permission,{'*':'deny'})
  const cursor=await call({provider:'cursor',model:'a-model'})
  assert.ok(cursor.cursor.permissions.deny.includes('Shell(*)'))
  assert.ok(!cursor.args.includes('--force'))
  const failed=await post({brief:'CLI failure'})
  assert.equal(failed.status,502)
  assert.doesNotMatch(await failed.text(),/private stderr|MoonDraw tests/)
  const all=await runs()
  await assert.rejects(stat(all.at(-1).cwd),{code:'ENOENT'})
  assert.equal(new Set(all.map(r=>r.cwd)).size,all.length)
})

test('canceling a running CLI cleans up its temporary image and directory',{timeout:5000},async t=>{
  const {env,home,runs}=await fixture(t,['codex'])
  const {bin}=(await discoverProviders(env))[0]
  const controller=new AbortController()
  const watcher=watch(home)
  t.after(()=>{controller.abort();watcher.close()})
  const started=new Promise(resolve=>watcher.on('change',(event,name)=>{
    if (event==='change' && name==='runs.jsonl') resolve()
  }))
  const job=cliDrawing({provider:'codex',brief:'Stall',png},{env,bin,signal:controller.signal})
  const stopped=assert.rejects(job,/stopped/)
  await started
  const [{cwd}]=await runs()
  assert.ok((await stat(join(cwd,'selection.png'))).isFile())
  controller.abort()
  await stopped
  await assert.rejects(stat(cwd),{code:'ENOENT'})
})

async function browserEditor(t,env,draw) {
  const {url}=await listen(t,env,draw)
  const browser=await openBrowser()
  t.after(()=>browser.close())
  const p=await browser.newPage({viewport:{width:1280,height:720}})
  const errors=[]
  p.on('pageerror',error=>errors.push(error.message))
  t.after(()=>assert.deepEqual(errors,[]))
  p.setDefaultTimeout(3500)
  await p.goto(url)
  return p
}

test('Place uses the selected CLI with image input and offers a manual handoff for a text-only model',async t=>{
  const {env,runs}=await fixture(t,['claude','codex'])
  const p=await browserEditor(t,env)
  const file={name:'private.png',mimeType:'image/png',buffer:Buffer.from(png.split(',')[1],'base64')}
  const place=()=>p.locator('.place-file').setInputFiles(file)
  const gear=p.locator('.agent-gear'),save=p.getByRole('button',{name:'Save settings'})
  await gear.click()
  await p.locator('[name=model]').selectOption('pencil')
  await save.click()
  await place()
  await p.locator('.place-hint').filter({hasText:'can’t read images'}).waitFor()
  await p.getByRole('button',{name:'Copy & paste',exact:true}).click()
  assert.ok(await p.getByRole('link',{name:'Source PNG'}).isVisible())
  await p.keyboard.press('Escape')
  assert.equal(await p.evaluate(()=>studio.agentMode),'connected')
  await gear.click()
  await p.locator('[name=provider]').selectOption('claude')
  await p.locator('[name=model]').selectOption('opus')
  await p.locator('[name=effort]').selectOption('max')
  await p.locator('[name=fast]').check()
  await save.click()
  await p.evaluate(()=>studio.select([studio.find('window')]))
  await place()
  await p.locator('dialog [name=guidance]').fill('Use smooth curves.')
  assert.deepEqual(await runs(),[])
  const sent=p.waitForRequest('**/agent')
  await p.getByRole('button',{name:'Convert to SVG'}).click()
  const request=(await sent).postDataJSON()
  assert.deepEqual([request.provider,request.model,request.effort,request.fast],['claude','opus','max',true])
  await p.getByRole('button',{name:'Place SVG',exact:true}).waitFor()
  const jobs=await runs()
  assert.equal(jobs.length,1)
  const [image,text]=JSON.parse(jobs[0].input).message.content
  assert.equal(image.source.data,request.png.split(',')[1])
  assert.match(text.text,/Use smooth curves\./)
  assert.doesNotMatch(text.text,/private\.png|Cockpit window|Lunar horizon/)
  assert.deepEqual(await p.evaluate(()=>studio.selection),['window'])
  await p.keyboard.press('Escape')
  assert.equal(await p.evaluate(()=>studio.undoStack.length),0)
})

test('settings persist per provider, filter capabilities by model, and bind to requests on separate pages',async t=>{
  const {env,runs}=await fixture(t)
  const jobs=[]
  const p=await browserEditor(t,env,request=>new Promise(resolve=>jobs.push({request,resolve})))
  const gear=p.locator('.agent-gear'),save=p.getByRole('button',{name:'Save settings'})
  const provider=p.locator('[name=provider]'),model=p.locator('[name=model]')
  const effort=p.locator('[name=effort]'),fast=p.locator('[name=fast]'),ask=p.locator('.ask input')
  const send=async prompt=>{
    await ask.fill(prompt)
    const received=p.waitForResponse(r=>r.url().endsWith('/agent'))
    const sending=p.waitForRequest('**/agent')
    await ask.press('Enter')
    const sent=(await sending).postDataJSON()
    return {sent,received}
  }
  assert.equal(await p.locator('.agent-name').textContent(),'Codex')
  await gear.click()
  assert.equal(await provider.inputValue(),'codex')
  assert.deepEqual(await provider.locator('option').allTextContents(),['Codex','Claude Code','Gemini CLI','OpenCode','Cursor Agent','Copy & paste'])
  await model.selectOption('sketch-pro')
  assert.deepEqual(await effort.locator('option').allTextContents(),['CLI default','Low','Ultra'])
  await effort.selectOption('ultra')
  await fast.check()
  await model.selectOption('pencil')
  assert.ok(await fast.isDisabled() && !await fast.isChecked())
  assert.equal(await effort.inputValue(),'')
  assert.deepEqual(await effort.locator('option').allTextContents(),['CLI default','Medium'])
  await model.selectOption('sketch-pro')
  await effort.selectOption('ultra')
  await fast.check()
  await shot(p,'provider-settings')
  await save.click()
  assert.equal(jobs.length,0)
  await p.reload()
  assert.ok(await p.locator('.fast-badge').isVisible())
  await p.evaluate(()=>studio.select([studio.find('window')]))
  const first=await send('A golden window')
  assert.deepEqual([first.sent.provider,first.sent.model,first.sent.effort,first.sent.fast],['codex','sketch-pro','ultra',true])
  assert.match(first.sent.brief,/Cockpit window/)
  assert.doesNotMatch(first.sent.brief,/Lunar horizon/)
  await gear.click()
  await provider.selectOption('claude')
  await model.selectOption('haiku')
  assert.ok(await effort.isHidden() && await fast.isDisabled())
  await model.selectOption('opus')
  await effort.selectOption('max')
  await fast.check()
  await save.click()
  assert.equal(await p.locator('.agent-name').textContent(),'Codex','the running task keeps its original provider')
  await p.locator('[data-cmd=add-page]').click()
  assert.equal(await p.locator('.agent-name').textContent(),'Claude Code')
  const second=await send('A new sun')
  assert.deepEqual([second.sent.provider,second.sent.model,second.sent.effort,second.sent.fast],['claude','opus','max',true])
  assert.doesNotMatch(second.sent.brief,/Cockpit window|Lunar horizon/)
  await p.locator('[data-cmd=add-page]').click()
  assert.equal(jobs.length,2)
  jobs[1].resolve(svg)
  await second.received
  await p.locator('[data-cmd=page-1][data-state=ready]').waitFor()
  await shot(p,'working-pages')
  await gear.click()
  jobs[0].resolve(svg)
  await first.received
  await p.locator('[data-cmd=page-0][data-state=ready]').waitFor()
  assert.ok(await provider.isVisible(),'a background review must not replace settings')
  await provider.selectOption('gemini')
  assert.ok(await effort.isHidden() && await fast.isHidden())
  await model.selectOption('custom')
  await p.locator('[name=custom-model]').fill('--flag')
  await save.click()
  assert.match(await p.locator('dialog .error').innerText(),/valid model ID/)
  await p.locator('[name=custom-model]').fill('my-new-model')
  await save.click()
  await gear.click()
  assert.equal(await p.locator('[name=custom-model]').inputValue(),'my-new-model')
  await provider.selectOption('codex')
  assert.equal(await model.inputValue(),'sketch-pro')
  assert.equal(await effort.inputValue(),'ultra')
  assert.ok(await fast.isChecked())
  await provider.selectOption('claude')
  assert.equal(await model.inputValue(),'opus')
  assert.equal(await effort.inputValue(),'max')
  assert.ok(await fast.isChecked())
  await p.getByRole('button',{name:'Cancel',exact:true}).click()
  assert.equal(await p.locator('.agent-name').textContent(),'Gemini CLI')
  assert.ok(await p.locator('.fast-badge').isHidden())
  assert.deepEqual(await runs(),[])
})

test('narrow screens can refresh the installed CLI list, enter a custom ID, or stay in copy and paste',async t=>{
  const {env,install,runs,second}=await fixture(t,[])
  const p=await browserEditor(t,env)
  const provider=p.locator('[name=provider]'),model=p.locator('[name=model]')
  await p.setViewportSize({width:390,height:844})
  const settings=async()=>{
    await p.locator('.spark').click()
    await p.locator('.popup [data-cmd=agent-settings]').click()
  }
  await settings()
  assert.equal(await provider.inputValue(),'manual')
  assert.deepEqual(await provider.locator('option').allTextContents(),['Copy & paste'])
  assert.match(await p.locator('dialog').innerText(),/No supported CLI/)
  await install('opencode')
  await p.locator('.rescan').click()
  await p.locator('[name=provider] option[value=opencode]').waitFor({state:'attached'})
  await provider.selectOption('opencode')
  assert.equal(await model.locator('option[value="local/draw-v1"]').count(),1)
  await model.selectOption('custom')
  await p.locator('input[name=custom-model]').fill('local/ink.1')
  await p.locator('[name=effort]').selectOption('high')
  await shot(p,'narrow-provider-settings')
  assert.ok(await p.locator('dialog').evaluate(d=>d.clientWidth>=d.scrollWidth))
  await p.getByRole('button',{name:'Save settings'}).click()
  await p.reload()
  await settings()
  assert.equal(await provider.inputValue(),'opencode')
  assert.equal(await p.locator('[name=custom-model]').inputValue(),'local/ink.1')
  await p.getByRole('button',{name:'Cancel',exact:true}).click()
  await rename(join(second,'opencode'),join(second,'uninstalled'))
  await install('codex')
  await p.reload()
  assert.equal(await p.evaluate(()=>studio.agentMode),'manual')
  await p.locator('.ask input').fill('Draw a tree')
  await p.locator('.ask input').press('Enter')
  assert.ok(await p.locator('dialog [aria-label=Prompt]').isVisible())
  assert.deepEqual(await runs(),[])
})

test('a missing executable never reroutes an existing prompt to another installed CLI',async t=>{
  const {env,second,runs}=await fixture(t,['codex','claude'])
  const p=await browserEditor(t,env)
  await rename(join(second,'codex'),join(second,'gone'))
  const ask=p.locator('.ask input')
  await ask.fill('Draw a lighthouse')
  await ask.press('Enter')
  await p.locator('.toast').filter({hasText:'Provider unavailable'}).waitFor()
  assert.equal(await ask.inputValue(),'Draw a lighthouse')
  assert.ok(await ask.isEditable())
  assert.deepEqual(await runs(),[])
  await p.locator('.agent-gear').click()
  await p.locator('.rescan').click()
  await p.locator('.agent-hint').filter({hasText:'1 installed CLI found'}).waitFor()
  assert.deepEqual(await p.locator('[name=provider] option').allTextContents(),['Claude Code','Copy & paste'])
  await p.locator('[name=provider]').selectOption('claude')
  await p.getByRole('button',{name:'Save settings'}).click()
  await ask.press('Enter')
  await p.locator('dialog .proof').waitFor()
  const calls=await runs()
  assert.equal(calls.length,1)
  assert.equal(calls[0].bin,join(second,'claude'))
  assert.match(calls[0].input,/Draw a lighthouse/)
})
