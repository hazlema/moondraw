import {xml,esc,attrs,artBox,parseArt,nameOf,safeName} from './svg.js'
import {tools,spinner} from './shell.js'
import {showAbout} from './about.js'

export const imageData=blob=>new Promise((resolve,reject)=>{
  const reader=new FileReader()
  reader.onload=()=>resolve(reader.result)
  reader.onerror=()=>reject(reader.error)
  reader.readAsDataURL(blob)
})
function download(data,name) {
  const url=URL.createObjectURL(data)
  const a=document.createElement('a')
  a.href=url
  a.download=name
  a.click()
  setTimeout(()=>URL.revokeObjectURL(url),30000)
}
export const svgBlob=s=>new Blob([s],{type:'image/svg+xml;charset=utf-8'})

// Returns the saved file's name and, where possible, how to write to it again.
// A repeat save returns the same object it was given.
async function saveDrawing(editor,page,data,known) {
  if (!editor.options.desktop && !known?.id && typeof window.showSaveFilePicker==='function') {
    let file=known?.handle,stream
    if (file) try {
      stream=await file.createWritable()
    } catch (error) {
      // The file is gone or access was refused. Pick it again.
      if (!['NotFoundError','NotAllowedError'].includes(error.name)) throw error
      file=null
    }
    if (!file) try {
      file=await window.showSaveFilePicker({
        suggestedName:page.title+'.svg',
        types:[{description:'SVG drawing',accept:{'image/svg+xml':['.svg']}}],
        excludeAcceptAllOption:true
      })
    } catch (error) {
      if (error.name==='AbortError' || error.name==='NotAllowedError') return
      // Some browsers expose the picker but block it in this context.
      if (!['SecurityError','NotSupportedError'].includes(error.name)) throw error
    }
    if (file) {
      stream??=await file.createWritable()
      try {
        await stream.write(data)
        await stream.close()
      } catch (error) {
        try {await stream.abort()} catch {}
        throw error
      }
      return file===known?.handle?known:{name:safeName(file.name),handle:file}
    }
  }
  if (editor.dead || editor.activePage!==page) return
  if (editor.options.desktopSave) {
    const response=await fetch('save',{method:'POST',body:data,redirect:'error',signal:editor.events.signal,
      headers:{'Content-Type':'image/svg+xml','X-MoonDraw-Name':encodeURIComponent(page.title),
        ...known?.id && {'X-MoonDraw-File':known.id}}})
    const result=await response.json()
    if (!response.ok) throw Error(result.error || 'Could not save the drawing.')
    if (known?.id && result.id===known.id) return known
    if (!result.unavailable) return result.name && {name:safeName(result.name),id:result.id}
  }
  // A plain download may have its own Save As dialog. Don't ask twice or
  // guess what name was chosen there.
  download(data,page.title+'.svg')
  return {name:page.title}
}

export async function raster(source,width,height,white=false) {
  const w=Math.ceil(width),h=Math.ceil(height)
  if (w*h>48e6 || w>16000 || h>16000 || w<1 || h<1) throw Error('Choose a smaller export size.')
  const art=parseArt(source)
  attrs(art,{width:w,height:h})
  const url=URL.createObjectURL(svgBlob(xml(art)))
  try {
    const img=new Image()
    img.src=url
    await img.decode()
    const c=document.createElement('canvas')
    c.width=w;c.height=h
    const ctx=c.getContext('2d')
    if (white) {ctx.fillStyle='white';ctx.fillRect(0,0,w,h)}
    ctx.drawImage(img,0,0,w,h)
    return await new Promise((ok,bad)=>c.toBlob(blob=>blob?ok(blob):bad(Error('Could not export the image.')),'image/png'))
  } finally {URL.revokeObjectURL(url)}
}
export const fileMethods={
  installFiles() {
    const {signal}=this.events
    for (const kind of ['open','place']) {
      const input=this.$('.'+kind+'-file')
      input.onchange=()=>{
        if (input.files?.length) this.readFile(input.files[0],kind)
        input.value=''
      }
    }
    this.view.addEventListener('dragover',e=>{if (e.dataTransfer.types.includes('Files')) e.preventDefault()})
    this.view.addEventListener('drop',e=>{
      if (e.dataTransfer.files.length) {
        e.preventDefault()
        this.readFile(e.dataTransfer.files[0],e.shiftKey?'place':'auto',this.world(this.local(e)))
      }
    })
    // Linux browsers paste the highlighted text on a middle click, even one
    // that ends a pan. No mouse event cancels that in every browser, but the
    // paste always arrives before the next task. Fields off the canvas keep it.
    let middleClick=false
    const allowPaste=()=>{middleClick=false}
    this.app.addEventListener('pointerup',e=>{
      if (e.button!==1 || e.target.matches('input,textarea') && !this.view.contains(e.target)) return
      middleClick=true
      setTimeout(allowPaste)
    },true)
    // A real Ctrl+V starts with a key press, which can overtake the timer.
    document.addEventListener('keydown',allowPaste,{capture:true,signal})
    document.addEventListener('paste',e=>{
      if (middleClick) {e.preventDefault();return}
      const path=e.composedPath()
      const background=this.options.standalone && [document.body,document.documentElement].includes(e.target)
      if (this.$('dialog').open || !background && !path.includes(this.host) ||
        path[0]?.matches?.('input,textarea,select,[contenteditable]')) return
      const file=e.clipboardData?.files[0]
      if (file) {e.preventDefault();this.readFile(file,'place');return}
      const text=e.clipboardData?.getData('text/plain')
      if (/<svg[\s>]/i.test(text) || this.clipboard) {e.preventDefault();this.paste(/<svg[\s>]/i.test(text)?text:this.clipboard)}
    },{signal})
    if (this.options.recovery) {
      this.host.addEventListener('moondraw-change',e=>{
        if (e.detail.kind==='load' && !this.started) return
        this.storeDraft()
      },{signal})
      window.addEventListener('beforeunload',e=>{
        this.finishText()
        if (this.pages.some(p=>p.pending || p.waiting || this.notRecovered && this.pageDirty(p))) {
          e.preventDefault()
          e.returnValue=''
        }
      },{signal})
    }
  },
  storeDraft() {
    if (!this.options.recovery) return
    try {
      const pages=this.pages.map(p=>({svg:p.current,name:p.title,dirty:this.pageDirty(p),
        file:p.savedFile?.id?p.savedFile:undefined}))
      localStorage.setItem(this.options.recovery,JSON.stringify({pages,active:this.pages.indexOf(this.activePage)}))
      this.notRecovered=false
    } catch {
      if (!this.notRecovered) this.notice('Local recovery unavailable. Save each edited page with Ctrl+S.')
      this.notRecovered=true
    }
  },
  async pasteFromMenu() {
    const owner=this.activePage
    try {
      const text=await navigator.clipboard.readText()
      if (this.dead || owner!==this.activePage) return
      if (/<svg[\s>]/i.test(text)) return this.paste(text)
    } catch {}
    if (!this.dead && owner===this.activePage) this.paste()
  },
  openDrawing(input,options) {
    if (this.options.standalone) return this.load(input,{...options,addPage:true})
    return this.replaceDocument(()=>this.load(input,options))
  },
  replaceDocument(next) {
    if (this.current===this.saved) return next()
    this.modal('Replace this drawing?',`<p>${esc(this.title)} has unsaved changes. Save an SVG first if you want to keep this version.</p>`,'Replace',next)
  },
  documentDialog(fresh) {
    const size=(name,label,value)=>`<div class="field">${label}
      ${spinner(label,`<input name="${name}" aria-label="${label}" type="number" required min="1" max="50000" step="any" value="${value}">`)}</div>`
    const start=()=>{
      this.modal(fresh?'New drawing':'Document settings',`
        <label class="field">Name <input name="name" type="text" autofocus maxlength="100" value="${fresh?'Untitled':esc(this.title)}"></label>
        ${size('w','Width (px)',fresh?1200:this.page.w)}
        ${size('h','Height (px)',fresh?900:this.page.h)}
        <p class="hint">${fresh?'Start with an empty, transparent SVG.':'Changing the canvas size keeps existing artwork in place.'}</p>`,
        fresh?'Create':'Apply',({name,w,h})=>{
          if (fresh) return this.load(null,{name,width:+w,height:+h,addPage:this.options.standalone})
          this.edit('Document settings',()=>{
            this.title=safeName(name)
            attrs(this.art,{width:w,height:h,viewBox:[this.page.x,this.page.y,w,h].join(' ')})
            this.page=artBox(this.art)
            this.fit()
          })
        })
    }
    if (fresh && !this.options.standalone) this.replaceDocument(start)
    else start()
  },
  renameLayer(el) {
    this.modal(el?'Rename layer':'Rename drawing',`<label class="field">Name<input autofocus name="name" type="text" required maxlength="100" value="${esc(el?nameOf(el):this.title)}"></label>`,
      'Rename',({name})=>{this.edit('Rename',()=>{
        if (el) el.setAttribute('aria-label',name.trim()||nameOf(el))
        else this.title=safeName(name)
      })})
  },
  async save(ask=false) {
    const owner=this.activePage
    if (owner.saving) return
    this.finishText()
    const svg=this.exportSVG(),title=this.title
    // A renamed page is a different file, so it asks where to save again.
    const known=!ask && owner.savedFile?.name===title?owner.savedFile:null
    let file={name:title}
    owner.saving=true
    try {
      if (this.options.onSave) await this.options.onSave(svg,title)
      else if (this.options.standalone) file=await saveDrawing(this,owner,svgBlob(svg),known)
      else download(svgBlob(svg),title+'.svg')
    } catch (error) {
      // Let the next save choose somewhere else.
      if (known) owner.savedFile=null
      if (!this.dead && owner===this.activePage) this.notice(error.message||'Could not save the drawing.')
      return
    } finally {owner.saving=false}
    if (!file || this.dead || !this.pages.includes(owner)) return
    // The user may have switched pages, renamed the page or kept drawing.
    if (owner.title===title) owner.title=file.name
    owner.saved=svg
    owner.savedTitle=file.name
    owner.savedFile=file
    this.storeDraft()
    this.renderPages()
    // No dialog appeared, so confirm where the drawing went.
    if (file===known && owner===this.activePage) this.notice('Saved to '+file.name+'.svg.')
  },
  exportDialog() {
    this.modal('Export drawing',`<label class="field">File name<input name="name" type="text" required value="${esc(this.title)}"></label>
      <label class="field">Format<select name="type"><option>SVG</option><option>PNG</option></select></label>
      <label class="field">Area<select name="area"><option value="all">Entire canvas</option><option value="selected" ${this.selection.length?'':'disabled'}>Selection only</option></select></label>
      <div class="png-options" hidden><label class="field">Scale<select name="scale"><option value="1">1×</option><option value="2">2×</option><option value="3">3×</option><option value="4">4×</option></select></label>
      <label class="check"><input type="checkbox" name="paper">White background</label></div>
      <p class="hint">Guides, grid lines and selection handles stay in the editor.</p>`,
      'Export',async ({name,type,area,scale,paper})=>{
        const art=area==='all'?this.art:this.fragment()
        const b=artBox(art)
        const data=type==='SVG'?svgBlob(xml(art)):await raster(xml(art),b.w*+scale,b.h*+scale,!!paper)
        download(data,safeName(name.replace(/\.png$/i,''))+'.'+type.toLowerCase())
      })
    const format=this.$('dialog [name=type]')
    format.onchange=()=>this.$('.png-options').hidden=format.value!=='PNG'
  },
  help(kind) {
    if (kind==='about') return showAbout(this)
    if (kind==='guide') return this.modal('Drawing together',`<p>Select a sketch, photo composition or a single part and describe the change below the canvas. With nothing selected, your description creates new artwork.</p>
      <p>Try “Turn these shapes into a spaceship” or “Crack the glass, keeping the frame intact.”</p>
      <p>MoonDraw includes only your selection and the definitions it needs. Check the preview before applying. Changes to the requested part require a fresh request.</p>
      <p>To turn a picture into editable shapes, choose File → Place SVG or image. Add optional guidance and choose Convert to SVG. Compare the result with the source before placing it. Use Place as image for a reference instead.</p>
      ${this.options.standalone?'<p>Choose Agent settings in the sparkle menu to pick a provider. Use + to work on another page while a request runs. When the tab shows a green sparkle, return to it and choose Review edit.</p>':''}
      <p>Copy the prompt to your own model and paste the resulting SVG, or connect the local agent. Applying a reply takes one undo step.</p>`)
    const groups=[
      ['Draw',Object.values(tools).map(([,name,key])=>[name,key])],
      ['Select & navigate',[['Select inside a group','Ctrl + click'],['Add to selection','Shift + click'],['Enter group or edit path','Double-click'],['Edit a layer name','F2'],['Pan','Space + drag'],['Zoom','Scroll'],['Fit canvas / selection','0 / 2'],['Toggle panels','F'],['Toggle grid',"′"],['Ignore snapping','Hold Alt'],['Place a guide','Drag from ruler']]],
      ['Nodes',[['Select nodes','Drag a box'],['Add to selection','Shift + drag'],['Toggle one node','Shift + click'],['Select all nodes on the path','Ctrl + A'],['Clear node selection','Esc'],['Add a midpoint','Double-click segment']]],
      ['Shape Builder',[['Isolate one region','Click'],['Merge regions','Drag'],['Remove regions','Alt + click or drag'],['Cancel a stroke','Esc'],['Return to Move','V']]],
      ['Text',[['Label / wrapped box','T, click / drag'],['Edit with Move','Double-click text'],['Bold / italic / underline','Ctrl + B / I / U'],['New line','Enter'],['Finish text','Ctrl or Cmd + Enter'],['Cancel text edit','Esc']]],
      ['Edit',[['Undo / redo','Ctrl + Z / Shift + Z'],['Group / ungroup','Ctrl + G / Shift + G'],['Duplicate','Ctrl + D'],['Draw inside / finish','D / Esc'],['Finish an open path','Enter'],['Ask agent','Ctrl + K'],['Save SVG','Ctrl + S']]]
    ]
    this.modal('Tools & shortcuts',`<p>Drop on a folder to group layers or on a shape to clip inside. The name and thumbnail work the same way. Drop on the top or bottom edge of a row to reorder.</p>
      <p>To clip to a whole group, select the folder, press D and drop the layer on it. Drag the selection box to move clipped artwork back into view.</p>
      <p>To use the dragged layer as a mask, hold Shift while dropping on a thumbnail. Click the Mask or Clip badge to release it.</p>`+groups.map(([name,items])=>'<h3>'+name+'</h3>'+items.map(([label,key])=>`<div class="keyrow"><span>${label}</span><kbd>${key}</kbd></div>`).join('')).join(''),'Done',null,true)
  }
}
