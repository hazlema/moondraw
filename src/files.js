import {svg,xml,esc,attrs,artBox,parseArt,remap,nameOf,safeName,round,pt,setMatrix,isRaster,maxSVG} from './svg.js'
import {tools} from './shell.js'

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
    document.addEventListener('paste',e=>{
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
      const pages=this.pages.map(p=>({svg:p.current,name:p.title,dirty:this.pageDirty(p)}))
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
  async readFile(file,mode,at=this.page && pt(this.page.cx,this.page.cy)) {
    const epoch=this.epoch
    try {
      const vector=/\.svg$/i.test(file.name) || file.type==='image/svg+xml'
      if (file.size>(vector?maxSVG:16000000)) throw Error(vector?'Use an SVG under 24 MB.':'Use a picture under 16 MB.')
      if (vector) {
        const text=await file.text()
        if (this.dead || this.epoch!==epoch) return
        const source=parseArt(text)
        if (mode!=='place') return this.openDrawing(text,{name:file.name})
        const vb=artBox(source)
        remap(source,()=>this.fresh())
        const g=svg('g',{'aria-label':safeName(file.name)})
        for (const {name,value} of source.attributes) if (!['width','height','viewBox','id','aria-label','preserveAspectRatio'].includes(name)) g.setAttribute(name,value)
        g.append(...source.children)
        const s=Math.min(1,this.page.w*.75/vb.w,this.page.h*.75/vb.h)
        setMatrix(g,new DOMMatrix().translate(at.x,at.y).scale(s).translate(-vb.cx,-vb.cy))
        this.add(g,'Place SVG')
      } else {
        const data=await imageData(file)
        if (!isRaster(data)) throw Error('Use an SVG or a PNG, JPEG, WebP or GIF picture.')
        const img=new Image()
        img.src=data
        await img.decode()
        if (this.dead || this.epoch!==epoch) return
        const s=Math.min(1,this.page.w*.7/img.width,this.page.h*.7/img.height)
        const width=img.width*s, height=img.height*s
        this.add(svg('image',{x:at.x-width/2,y:at.y-height/2,width,height,href:data,'aria-label':file.name||'Image'}),'Place image')
      }
      this.switchTool('select')
    } catch (err) {this.notice(err.message)}
  },
  documentDialog(fresh) {
    const start=()=>{
      this.modal(fresh?'New drawing':'Document settings',`
        <label class="field">Name <input name="name" type="text" autofocus maxlength="100" value="${fresh?'Untitled':esc(this.title)}"></label>
        <label class="field">Width (px)<input name="w" type="number" required min="1" max="50000" step="any" value="${fresh?1200:this.page.w}"></label>
        <label class="field">Height (px)<input name="h" type="number" required min="1" max="50000" step="any" value="${fresh?900:this.page.h}"></label>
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
  editText(el,pos) {
    this.modal(el?'Edit text':'Add text',`<label class="field">Text<input autofocus type="text" name="text" required maxlength="3000" value="${esc(el?.textContent||'')}"></label>`,el?'Apply':'Add text',({text})=>{
      this.edit(el?'Edit text':'Add text',()=>{
        if (!el) {
          el=svg('text',{...this.paintAttrs(),x:round(pos.x),y:round(pos.y),'font-size':this.fontSize,'font-family':this.font})
          this.insert(el)
        }
        el.textContent=text
      })
    })
  },
  async save() {
    const svg=this.exportSVG(),owner=this.activePage,title=this.title
    try {
      if (this.options.onSave) await this.options.onSave(svg,title)
      else download(svgBlob(svg),title+'.svg')
    } catch (error) {
      if (!this.dead && owner===this.activePage) this.notice(error.message||'Could not save the drawing.')
      return
    }
    if (this.dead || !this.pages.includes(owner)) return
    owner.saved=svg
    owner.savedTitle=title
    this.storeDraft()
    if (owner===this.activePage) this.refresh()
    else this.renderPages()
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
    if (kind==='about') return this.modal('MoonDraw',`<p>A vector sketchbook for drawing by hand and collaborating with an agent.</p><p>Version 0.1.0</p><p class="hint">Built with native SVG, Paper.js geometry, DM Sans and Lucide icons. Third-party notices are included in this file.</p>`)
    if (kind==='guide') return this.modal('Drawing together',`<p>Select a sketch, photo composition or a single part and describe the change below the canvas. With nothing selected, your description creates new artwork.</p>
      <p>Try “Turn these shapes into a spaceship” or “Crack the glass, keeping the frame intact.”</p>
      <p>MoonDraw includes only your selection and the definitions it needs. Check the preview before applying. Changes to the requested part require a fresh request.</p>
      ${this.options.standalone?'<p>Choose Agent settings in the sparkle menu to pick a provider. Use + to work on another page while a request runs. When the tab shows a green sparkle, return to it and choose Review edit.</p>':''}
      <p>Copy the prompt to your own model and paste the resulting SVG, or connect the local agent. Applying a reply takes one undo step.</p>`)
    const groups=[
      ['Draw',Object.values(tools).map(([,name,key])=>[name,key])],
      ['Select & navigate',[['Select inside a group','Ctrl + click'],['Add to selection','Shift + click'],['Enter group or edit path','Double-click'],['Edit a layer name','F2'],['Pan','Space + drag'],['Zoom','Scroll'],['Fit canvas / selection','0 / 2'],['Toggle grid',"′"],['Ignore snapping','Hold Alt'],['Place a guide','Drag from ruler']]],
      ['Edit',[['Undo / redo','Ctrl + Z / Shift + Z'],['Group / ungroup','Ctrl + G / Shift + G'],['Duplicate','Ctrl + D'],['Draw inside / finish','D / Esc'],['Add a midpoint in Node mode','Double-click segment'],['Finish an open path','Enter'],['Ask agent','Ctrl + K'],['Save SVG','Ctrl + S']]]
    ]
    this.modal('Tools & shortcuts',`<p>Drag a layer onto a shape’s name to clip it inside. Drop it on a thumbnail to use it as a mask. Move it out or choose Object → Release mask.</p>`+groups.map(([name,items])=>'<h3>'+name+'</h3>'+items.map(([label,key])=>`<div class="keyrow"><span>${label}</span><kbd>${key}</kbd></div>`).join('')).join(''),'Done',null,true)
  }
}
