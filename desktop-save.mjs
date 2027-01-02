import {execFile} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {lstat,rename,unlink,writeFile} from 'node:fs/promises'
import {homedir} from 'node:os'
import {basename,dirname,isAbsolute,join} from 'node:path'
import {promisify} from 'node:util'
import {executable} from './providers.mjs'
import {maxSVG,safeName} from './src/svg.js'

const run=promisify(execFile)

async function writeDrawing(selected,svg) {
  const file=/\.svg$/i.test(selected)?selected:selected+'.svg'
  try {
    await writeFile(file,svg,{flag:'wx'})
  } catch (error) {
    // Only the exact path the user picked has passed overwrite confirmation.
    if (error.code!=='EEXIST' || file!==selected) throw error
    const old=await lstat(file)
    if (!old.isFile()) throw Error('Choose a regular file.')
    // Do not truncate an existing drawing if a write fails partway through.
    const tmp=join(dirname(file),'.moondraw-'+randomUUID()+'.tmp')
    try {
      await writeFile(tmp,svg,{flag:'wx',mode:old.mode & 0o777})
      await rename(tmp,file)
    } finally {await unlink(tmp).catch(()=>{})}
  }
  return file
}

// Only advertise desktop saving when the local session can show a picker.
// The request supplies a suggested name. Only the picker supplies a path. Each
// picked path gets a random ID, so a repeat save can reuse it without a dialog.
export async function desktopSave(env,nativePicker) {
  if (!nativePicker && !env.DISPLAY && !env.WAYLAND_DISPLAY) return
  const picker=nativePicker || await executable('zenity',env)
  if (!picker) return
  let directory=env.HOME || homedir()
  const files=new Map()
  return async (req,reply,signal)=>{
    let title,svg
    try {
      title=decodeURIComponent(req.headers['x-moondraw-name'] || '')
      if (!title || safeName(title+'.svg')!==title) throw Error()
      let size=0
      const chunks=[]
      for await (const chunk of req) {
        if ((size+=chunk.length)>maxSVG) return reply(413,{error:'Use an SVG under 24 MB.'})
        chunks.push(chunk)
      }
      svg=Buffer.concat(chunks)
      if (!/^<svg[\s/>]/.test(svg.toString('utf8',0,5))) throw Error()
    } catch {return reply(400,{error:'Expected an SVG drawing and a file name.'})}
    let id=req.headers['x-moondraw-file'],selected=files.get(id)
    if (!selected) try {
      const args=nativePicker?['--save-dialog',directory,title+'.svg']:['--file-selection','--save','--confirm-overwrite',
        '--title=Save SVG · MoonDraw','--filename='+join(directory,title+'.svg'),
        '--file-filter=SVG drawings | *.svg *.SVG']
      const {stdout}=await run(picker,args,{env,signal})
      if (nativePicker && !stdout) return reply(200,{canceled:true})
      selected=nativePicker?stdout:stdout.replace(/\n$/,'')
    } catch (error) {
      if (signal.aborted) return
      if (!nativePicker && (error.code==='ENOENT' || /cannot open display/i.test(error.stderr))) return reply(200,{unavailable:true})
      if (!nativePicker && error.code===1) return reply(200,{canceled:true})
      return reply(500,{error:'Could not open the Save As dialog.'})
    }
    if (signal.aborted) return
    if (!isAbsolute(selected)) return reply(400,{error:'Choose a local SVG file.'})
    try {
      const file=await writeDrawing(selected,svg)
      directory=dirname(file)
      if (!files.has(id)) files.set(id=randomUUID(),file)
      reply(200,{name:basename(file),id})
    } catch (error) {
      if (error.code==='EEXIST') return reply(409,{error:'That SVG already exists. Select the existing .svg file to replace it.'})
      reply(500,{error:'Could not write the SVG. Check the folder permissions and free space.'})
    }
  }
}
