// Optional local bridge. The standalone HTML works without a server or login.
import {createServer} from 'node:http'
import {execFile} from 'node:child_process'
import {readFile} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
import {cliDrawing,discoverProviders,DrawingError,pngHeader,publicProviders} from './providers.mjs'
import {checkOptions} from './src/provider-options.js'
import {desktopSave} from './desktop-save.mjs'

export {codexDrawing} from './providers.mjs'

const limit=6*1024*1024
const fields=new Set(['brief','png','provider','model','effort','fast'])
export function makeServer(draw=cliDrawing,{env=process.env,prefix='/',nativePicker,fetchVersion}={}) {
  const dialog=desktopSave(env,nativePicker)
  return createServer(async(req,res)=>{
    const reply=(status,object)=>{
      if (!res.destroyed) res.writeHead(status,{'Content-Type':'application/json'}).end(JSON.stringify(object))
    }
    const host=req.headers.host,port=req.socket.localPort
    res.setHeader('Cache-Control','no-store')
    res.setHeader('X-Frame-Options','DENY')
    res.setHeader('X-Content-Type-Options','nosniff')
    res.setHeader('Referrer-Policy','strict-origin')
    res.setHeader('Cross-Origin-Resource-Policy','same-origin')
    if (!['127.0.0.1:'+port,'localhost:'+port].includes(host)) return reply(403,{})
    if (!req.url.startsWith(prefix)) return reply(404,{})
    req.url=req.url.slice(prefix.length-1)
    if (req.method==='GET' && req.url==='/') {
      const html=await readFile(new URL('MoonDraw.html',import.meta.url),'utf8').catch(()=>null)
      if (!html) return reply(503,{error:'Build MoonDraw first.'})
      const providers=publicProviders(await discoverProviders(env))
      const data=JSON.stringify(providers).replaceAll('<','\\u003c')
      const save=(await dialog?' data-save-dialog':'')+(nativePicker?' data-desktop':'')
      res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'})
      return res.end(html.replace('<!--local-provider-->',()=>'<script type="application/json" id="moondraw-providers"'+save+'>'+data+'</script>'))
    }
    const updates=fetchVersion && (req.url==='/updates' || req.url==='/updates/daily')
    if (req.method!=='POST' || (!updates && !['/agent','/providers','/fonts','/save'].includes(req.url))) return reply(404,{})
    const type=req.url==='/save'?'image/svg+xml':'application/json'
    if (req.headers.origin!=='http://'+host || req.headers['content-type']!==type) return reply(403,{})
    if (updates) {
      req.resume()
      try {
        // Only opt-in daily checks count as version file downloads. Never
        // forward the launch URL, request headers or drawing content.
        const url=req.url==='/updates/daily'?
          'https://github.com/hazlema/moondraw/releases/latest/download/moondraw-version.json':
          'https://api.github.com/repos/hazlema/moondraw/releases/latest'
        const response=await fetchVersion(url,{signal:AbortSignal.timeout(8000)})
        if (response.ok) {
          const {tag_name,draft,prerelease}=await response.json()
          if (!draft && !prerelease && typeof tag_name==='string' && /^v\d{1,9}\.\d{1,9}\.\d{1,9}$/.test(tag_name))
            return reply(200,{tag_name})
        }
      } catch {}
      return reply(502,{})
    }
    if (req.url==='/fonts') {
      // Only on request. Fontconfig supplies family names, never files or paths.
      // An empty list lets the editor offer the browser's own font picker API.
      req.resume()
      return execFile('fc-list',['--format=%{family[0]}\\n'],{env,timeout:3000,windowsHide:true},(err,out)=>{
        const families=err?[]:out.split('\n').map(name=>name.trim()).filter(Boolean)
        reply(200,{families:[...new Set(families)]})
      })
    }
    if (req.url==='/providers') {
      req.resume()
      return reply(200,{providers:publicProviders(await discoverProviders(env))})
    }
    const controller=new AbortController()
    res.once('close',()=>controller.abort())
    if (req.url==='/save') {
      const save=await dialog
      if (!save) return reply(200,{unavailable:true})
      return save(req,reply,controller.signal)
    }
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
      if (Object.keys(body).some(k=>!fields.has(k)) || typeof brief!=='string' || !brief.trim() || brief.length>200000 ||
        png!==undefined && (typeof png!=='string' || !png.startsWith(pngHeader+'iVBORw0KGgo') || !/^[a-zA-Z0-9+/=]+$/.test(png.slice(pngHeader.length)))) throw Error()
    } catch {return reply(400,{error:'Expected a drawing brief and an optional PNG. Try a smaller selection.'})}
    // Resolve again at submission. Never substitute a different provider if
    // an executable disappeared after the settings dialog was opened.
    const {brief,png,provider='codex',model='',effort='',fast=false}=body
    const selected=(await discoverProviders(env)).find(p=>p.id===provider)
    if (!selected) return reply(400,{error:'Provider unavailable. Refresh Agent settings or choose Copy & paste.'})
    const error=checkOptions(selected,{model,effort,fast},!!png)
    if (error) return reply(400,{error})
    if (controller.signal.aborted) return
    try {
      const svg=await draw({brief,png,provider,model,effort,fast},{signal:controller.signal,bin:selected.bin,env})
      reply(200,{svg})
    } catch (error) {
      reply(502,{error:error instanceof DrawingError?error.message:'The agent could not complete the request.'})
    }
  })
}
if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const port=Number(process.env.PORT||4321)
  makeServer().listen(port,'127.0.0.1',()=>console.log('MoonDraw · http://127.0.0.1:'+port+' · Local agents on request'))
}
