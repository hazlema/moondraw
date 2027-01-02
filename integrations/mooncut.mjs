// Generate an opt-in preview using a temporary source copy. Never patch a
// sibling checkout or modify an installed version of MoonCut.
import {existsSync} from 'node:fs'
import {cp,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {pathToFileURL,fileURLToPath} from 'node:url'

const project=fileURLToPath(new URL('../',import.meta.url))
const read=file=>readFile(file,'utf8')
const put=(s,at,replacement)=>{
  if (s.split(at).length!==2) throw Error('MoonCut source changed. Check the integration at '+at)
  return s.replace(at,()=>replacement)
}
export const moonCutDir=process.env.MOONCUT_DIR || join(project,existsSync(join(project,'../MoonCut/build.mjs'))?'../MoonCut':'../mooncut')
export async function preview(source=moonCutDir) {
  const work=await mkdtemp(join(tmpdir(),'moondraw-mooncut-'))
  try {
    for (const item of ['src','Examples','src-tauri/tauri.conf.json','build.mjs'])
      await cp(join(source,item),join(work,item),{recursive:true})
    const src=join(work,'src')
    const editor=await read(join(project,'dist/moondraw.js'))
    const adapter=await read(join(project,'integrations/asset-surface.js'))
    let js=await read(join(src,'asset-generator.js'))
    js=put(js,'    function showResult(result){', '    const surface=drawingSurface(panel,stage,dialog,showResult,note);\n    function showResult(result){')
    js=put(js,"      if(problem&&active())status.scrollIntoView({block:'nearest'});",
      "      if(problem&&active()){status.scrollIntoView({block:'nearest'});if(!shader)surface.problem(message)}")
    js=put(js,"      el('#artPlaceholder').hidden=!!draft;","      el('#artPlaceholder').hidden=!!draft;\n      surface.show(draft,shader);")
    js=put(js,'      references.lock(waiting||pasting);','      references.lock(waiting||pasting);\n      surface.busy(waiting);')
    js=put(js,'      panel.hidden=true;dialog.setAttribute','      surface.dispose();\n      panel.hidden=true;dialog.setAttribute')
    js=put(js,"    el('#backToAssets').onclick=back;",`    function leaveGenerator(){
      if(!shader && !saving && surface.hasChanges() && !confirm('Discard your drawing edits and return to Assets?'))return;
      back()
    }
    el('#backToAssets').onclick=leaveGenerator;`)
    js=put(js,'escape:()=>job?cancel():back()', 'escape:()=>job?cancel():leaveGenerator()')
    js=put(js,'      if(pasting)return previewPaste();',`      if(pasting)return previewPaste();
      if(!shader && surface.hasChanges() && !confirm('Replace your edited drawing with a new draft?'))return;`)
    js=put(js,'        const title=name.value.trim();','        if(!shader)surface.sync(draft);\n        const title=name.value.trim();')
    await writeFile(join(src,'asset-generator.js'),editor+'\n'+adapter+'\n'+js)
    let html=await read(join(src,'layout.html'))
    const title='<h2 id="generateTitle">Generate asset</h2>'
    html=put(html,title,title+'<button id="startDrawing" hidden>Start drawing</button><button id="expandDrawing" hidden>Expand editor</button>')
    await writeFile(join(src,'layout.html'),html)
    let refs=await read(join(src,'asset-references.js'))
    refs=put(refs,'    if(!panel.isConnected||panel.hidden',`    if(e.composedPath().some(el=>el.id==='moonDrawHost'))return;
    if(!panel.isConnected||panel.hidden`)
    await writeFile(join(src,'asset-references.js'),refs)
    const style=await read(join(project,'integrations/asset-surface.css'))
    await writeFile(join(src,'assets.css'),await read(join(src,'assets.css'))+'\n'+style)
    const entry=join(src,'editor.js')
    let shortcuts=await read(entry)
    shortcuts=put(shortcuts,'  const action=projectShortcut(e);',"  if (e.composedPath().some(el=>el.id==='moonDrawHost'))return;\n  const action=projectShortcut(e);")
    await writeFile(entry,shortcuts)
    await import(pathToFileURL(join(work,'build.mjs')))
    const output=join(project,'dist/MoonCut-with-MoonDraw.html')
    await cp(join(work,existsSync(join(work,'MoonCut.html'))?'MoonCut.html':'Mooncut.html'),output)
    return output
  } finally {await rm(work,{recursive:true,force:true})}
}
if (process.argv[1]===fileURLToPath(import.meta.url)) console.log('Preview ready at',await preview())
