// Optional local bridge. The standalone HTML works without a server or login.
import {createServer} from 'node:http'
import {execFile} from 'node:child_process'
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'

const limit=6*1024*1024
const pngHeader='data:image/png;base64,'
export async function codexDrawing({brief,png},{signal,bin=process.env.MOONDRAW_CODEX_BIN || 'codex'}) {
  const dir=await mkdtemp(join(tmpdir(),'moondraw-'))
  try {
    const args=['exec','--ephemeral','--skip-git-repo-check','--sandbox','read-only','--ignore-user-config',
      '--no-subagents','--no-read-memories','--web-search','disabled','--disable','shell_tool','--disable','apps',
      '--disable','plugins','--disable','hooks','--disable','image_generation','--color','never']
    if (png) {
      await writeFile(join(dir,'selection.png'),Buffer.from(png.slice(pngHeader.length),'base64'),{flag:'wx',mode:0o600})
      args.push('--image','selection.png')
    }
    args.push('-')
    return await new Promise((resolve,reject)=>{
      const child=execFile(bin,args,{cwd:dir,signal,timeout:240000,maxBuffer:2*1024*1024,windowsHide:true},(err,out)=>{
        if (!err && out.trim()) return resolve(out.trim())
        if (err?.code==='ENOENT') reject(Error('Codex was not found. Use Copy & paste or install the Codex CLI.'))
        else if (err?.killed) reject(Error('The drawing request stopped or timed out.'))
        else reject(Error('Codex did not return a drawing. Check your CLI login or use Copy & paste.'))
      })
      child.stdin.on('error',()=>{})
      child.stdin.end('Return the requested static SVG as text. Do not run tools, read files or write files.\n'+brief)
    })
  } finally {await rm(dir,{recursive:true,force:true})}
}

export function makeServer(draw=codexDrawing) {
  return createServer(async(req,res)=>{
    const reply=(status,object)=>{
      if (!res.destroyed) res.writeHead(status,{'Content-Type':'application/json'}).end(JSON.stringify(object))
    }
    const host=req.headers.host, port=req.socket.localPort
    res.setHeader('Cache-Control','no-store')
    res.setHeader('X-Frame-Options','DENY')
    res.setHeader('X-Content-Type-Options','nosniff')
    if (!['127.0.0.1:'+port,'localhost:'+port].includes(host)) return reply(403,{})
    if (req.method==='GET' && req.url==='/') {
      const html=await readFile(new URL('MoonDraw.html',import.meta.url),'utf8').catch(()=>null)
      if (!html) return reply(503,{error:'Build MoonDraw first.'})
      res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'})
      return res.end(html.replace('<!--local-provider-->','<meta name="moondraw-provider" content="Codex">'))
    }
    if (req.method!=='POST' || req.url!=='/agent') return reply(404,{})
    if (req.headers.origin!=='http://'+host || req.headers['content-type']!=='application/json') return reply(403,{})
    const controller=new AbortController()
    res.once('close',()=>controller.abort())
    let body
    try {
      let count=0
      const chunks=[]
      for await (const chunk of req) {
        if ((count+=chunk.length)>limit) return reply(413,{error:'Choose a smaller selection.'})
        chunks.push(chunk)
      }
      body=JSON.parse(Buffer.concat(chunks).toString())
      const {brief,png}=body
      if (typeof brief!=='string' || !brief.trim() || brief.length>200000 ||
        png!==undefined && (typeof png!=='string' || !png.startsWith(pngHeader+'iVBORw0KGgo') || !/^[a-zA-Z0-9+/=]+$/.test(png.slice(pngHeader.length)))) throw Error()
    } catch {return reply(400,{error:'Expected a drawing brief and an optional PNG. Try a smaller selection.'})}
    try {
      const svg=await draw({brief:body.brief,png:body.png},{signal:controller.signal})
      reply(200,{svg})
    } catch (error) {reply(502,{error:draw===codexDrawing && /^Codex |^The drawing request/.test(error.message)?error.message:'The agent could not complete the request.'})}
  })
}
if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const port=Number(process.env.PORT||4321)
  makeServer().listen(port,'127.0.0.1',()=>console.log('MoonDraw · http://127.0.0.1:'+port+' · Codex on request'))
}
