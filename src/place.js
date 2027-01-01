import {artBox,esc,isRaster,list,localMatrix,maxSVG,parseArt,pt,rect,remap,safeName,setMatrix,svg} from './svg.js'
import {imageData} from './files.js'
import {capabilities} from './provider-options.js'
import {icon} from './shell.js'

function destination(page,at,width,height,portion) {
  const s=Math.min(1,page.w*portion/width,page.h*portion/height)
  return rect(at.x-width*s/2,at.y-height*s/2,width*s,height*s)
}

// Decode just the chosen file. A fresh PNG strips metadata and keeps even
// noisy, transparent images within the bridge's 6 MiB JSON request limit.
async function picture(file,preview=true) {
  let image
  try {image=await createImageBitmap(file)}
  catch {throw Error('Choose a static SVG or a picture your browser can read.')}
  try {
    const {width,height}=image
    const s=preview?Math.min(1,1536/Math.max(width,height),Math.sqrt(1e6/(width*height))):1
    if (!preview && (width*height>48e6 || Math.max(width,height)>16000)) throw Error('Use a smaller image for the reference.')
    const canvas=document.createElement('canvas')
    canvas.width=Math.max(1,Math.floor(width*s))
    canvas.height=Math.max(1,Math.floor(height*s))
    const ctx=canvas.getContext('2d')
    ctx.imageSmoothingQuality='high'
    ctx.drawImage(image,0,0,canvas.width,canvas.height)
    const png=canvas.toDataURL('image/png')
    if (!isRaster(png)) throw Error('Could not prepare this picture. Try a smaller image.')
    return {width,height,png}
  } finally {image.close()}
}

export const placeMethods={
  async readFile(file,mode,at) {
    const owner=this.activePage
    try {
      const vector=/\.svg$/i.test(file.name) || file.type==='image/svg+xml'
      if (file.size>(vector?maxSVG:16000000)) throw Error(vector?'Use an SVG under 24 MB.':'Use a picture under 16 MB.')
      if (vector) {
        const text=await file.text()
        if (this.dead || owner!==this.activePage) return
        const source=parseArt(text)
        if (mode!=='place') return this.openDrawing(text,{name:file.name})
        const vb=artBox(source)
        const target=destination(this.page,at || pt(this.page.cx,this.page.cy),vb.w,vb.h,.75)
        this.add(this.placedVector(source,file.name,target),'Place SVG')
        return
      }
      const image=await picture(file)
      if (this.dead || owner!==this.activePage || this.$('dialog').open) return
      this.placeDialog({...image,file,at,inside:this.inside,focusGroup:this.focusGroup})
    } catch (err) {
      if (!this.dead && owner===this.activePage) this.notice(err.message)
    }
  },
  pictureTarget({at,width,height}) {
    return destination(this.page,at || pt(this.page.cx,this.page.cy),width,height,.7)
  },
  // The picture was converted independently of the canvas. Refit it after a
  // resize and offer page-level placement if the destination is no longer editable.
  reviewPlacement(session) {
    let place=session.place
    const id=place.inside || place.focusGroup
    if (id && !this.canEdit([this.find(id)])) place={...place,inside:null,focusGroup:null,fallback:true}
    return {...session,place,target:this.pictureTarget(place),stamp:this.requestState([])}
  },
  // The same layout is used for direct SVGs, conversion previews and final
  // placement. A model returning a different viewBox must not stretch the art.
  placedVector(source,name,target) {
    if (!list(source).length) throw Error('This SVG has no artwork to place.')
    const vb=artBox(source)
    remap(source,()=>this.fresh())
    const group=svg('g',{'aria-label':safeName(name)})
    for (const {name,value} of source.attributes) {
      if (!['width','height','viewBox','aria-label','preserveAspectRatio','transform'].includes(name))
        group.setAttribute(name,value)
    }
    group.append(...source.children)
    const s=Math.min(target.w/vb.w,target.h/vb.h)
    setMatrix(group,new DOMMatrix().translate(target.cx,target.cy).scale(s).translate(-vb.cx,-vb.cy).multiply(localMatrix(source)))
    return group
  },
  placeDialog(place,guidance='',problem='') {
    const {file,width,height,png}=place
    const owner=this.activePage
    const config=this.agentConfig(),label=this.agentLabel()
    const provider=this.providers?.find(p=>p.id===config.provider)
    const textOnly=provider && !capabilities(provider,config.model).images
    const manual=this.agentMode==='manual' || textOnly
    const busy=this.pending || this.waiting
    const detail=busy?'Finish this page’s agent request before converting another picture.':
      textOnly?label.name+' can’t read images with this model. Use Copy & paste for this picture.':
      manual?'Copy the prompt and attach the PNG to your model. Paste its SVG here to review.':
      'Send just this picture and your guidance to '+[label.name,label.detail].filter(Boolean).join(' · ')+'.'
    this.modal('Place image',`
      <div class="place-source">
        <img class="proof" alt="Image to place">
        <div class="line"><span>${esc(file.name||'Image')}</span><span>${width} × ${height} px</span></div>
      </div>
      <label class="place-guidance">Guidance <span>Optional</span>
        <textarea autofocus name="guidance" maxlength="3000" placeholder="Keep the silhouette, simplify the shading, remove the background…">${esc(guidance)}</textarea>
      </label>
      <p class="place-hint">${icon('sparkles',16)}<span>${esc(detail)}</span></p>`,
      textOnly?'Copy & paste':'Convert to SVG',({guidance})=>{
        if (this.pending || this.waiting) throw Error('Finish the current request first.')
        dialog.close()
        this.ask(guidance.trim(),{...place,manual}).catch(err=>this.notice(err.message))
      })
    const dialog=this.$('dialog'),form=dialog.querySelector('form')
    form.querySelector('.proof').src=png
    form.querySelector('.primary').disabled=!!busy
    const error=form.querySelector('.error')
    if (problem) {error.textContent=problem;error.hidden=false}
    const embed=document.createElement('button')
    embed.type='button'
    embed.textContent='Place as image'
    embed.onclick=async()=>{
      embed.disabled=true
      form.querySelector('.primary').disabled=true
      try {
        let href=await imageData(file)
        if (!isRaster(href)) href=(await picture(file,false)).png
        if (!dialog.open || !form.isConnected || owner!==this.activePage) return
        const {x,y,w,h}=this.pictureTarget(place)
        const image=svg('image',{x,y,width:w,height:h,href,'aria-label':file.name||'Image'})
        if (!this.edit('Place image',()=>this.insert(image,place))) throw Error('Could not place this image. Check the destination and file size.')
        dialog.close()
      } catch (err) {error.textContent=err.message;error.hidden=false}
      finally {
        embed.disabled=false
        form.querySelector('.primary').disabled=!!busy
      }
    }
    form.querySelector('.actions').prepend(embed)
  }
}
