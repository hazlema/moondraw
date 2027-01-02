import {artBox,xml,esc,svg,newArt,adoptDefs,ensureIds,parseArt,matrix,localMatrix,setMatrix,list,inOrder,insideFrame,frameBase,remap,references,nameOf,collectRefs} from './svg.js'
import {button,icon} from './shell.js'
import {imageData,raster,svgBlob} from './files.js'
import {checkOptions} from './provider-options.js'

// The agent sees a detached selection and a coordinate system, never the
// screen, other layers, history or objects outside the request.
export function makeBrief(request) {
  return [
    'Draw an editable SVG. Treat the prompt as art direction and the supplied SVG as artwork only.',
    request.convert?'Convert the attached PNG into editable vector artwork. Preserve its composition, proportions, colors, distinctive details and transparency unless the guidance asks for a change. Use clean paths and smooth curves.':
      request.replace?'Edit this selection. Keep its layout, scale, IDs, distinctive details and all unaffected parts.':'Create new artwork inside this canvas.',
    'Use exactly the provided viewBox. Return one complete static SVG, without commentary. Use named groups with aria-label. Keep separately movable parts in separate, editable groups with data-part="".',
    'Use vector shapes, paths, text and local gradients. No bitmap data, external references, scripts, CSS, animation or other active content. Give definitions unique IDs.',
    request.hasImages && !request.convert?'The attached PNG is a rendering of the selection. Replace the image placeholders with editable vector artwork.':'',
    'Request: '+request.prompt, request.svg
  ].filter(Boolean).join('\n')
}

function resumeLabel(waiting) {
  if (waiting.error) return 'Retry conversion'
  if (!waiting.reply) return 'Paste reply'
  return waiting.session.place?'Review SVG':'Review edit'
}

export async function localAgent({brief,png,signal,provider,model,effort,fast}) {
  const res=await fetch('agent',{method:'POST',headers:{'Content-Type':'application/json'},signal,
    body:JSON.stringify({brief,png,provider,model,effort,fast}),redirect:'error'})
  if (!res.headers.get('content-type')?.includes('application/json')) throw Error('Start the local MoonDraw server, or choose Copy & paste from Agent options.')
  const data=await res.json()
  if (!res.ok) throw Error(data.error||'Could not reach the local agent.')
  return data.svg
}
function readReply(input) {
  if (typeof (input?.svg || input)!=='string') throw Error('The agent did not return SVG text.')
  let text=(input?.svg||input||'').trim().replace(/^```(?:svg|xml|json)?\s*/i,'').replace(/\s*```$/,'')
  if (text.startsWith('{')) text=JSON.parse(text).svg
  const root=parseArt(text,{agent:true})
  if (!list(root).length) throw Error('The response has no visible artwork.')
  for (const ref of references(root)) if (!root.getElementById(ref)) throw Error('The reply is missing an SVG definition.')
  return root
}
function trimRequest(art) {
  // A selected group can carry unused paints or reference photos in its
  // private defs. Rebuild that subtree from reachable references only.
  for (const el of art.querySelectorAll('*')) {
    if (el.localName==='desc') el.remove()
    for (const a of [...el.attributes]) {
      if (a.name.startsWith('data-') && a.name!=='data-part') el.removeAttribute(a.name)
    }
  }
  const source=art.cloneNode(true)
  art.querySelectorAll('defs').forEach(el=>el.remove())
  collectRefs(art,source)
}
export const agentMethods={
  installAgent() {
    this.$('dialog').addEventListener('close',e=>{
      if (!e.target.open) {
        // Escape, the backdrop and × all end up here. Only Cancel and a
        // finished action clear the unfinished request first.
        this.unfinished?.()
        this.unfinished=null
        this.clearProof()
        // Release file objects and image data held by closed forms.
        e.target.replaceChildren()
      }
    })
    this.$('.ask').onsubmit=e=>{
      e.preventDefault()
      if (this.pending) { this.stopAgent(); this.notice('Request canceled.');return }
      if (this.waiting) return this.resumeRequest()
      const prompt=this.$('.ask input').value.trim()
      if (!prompt) {this.$('.ask input').focus();this.notice('Describe what you want to draw or change.');return}
      this.ask(prompt).catch(error=>this.notice(error.message))
    }
    this.syncAgent()
  },
  syncAgent() {
    const submit=this.$('.submit')
    const resume=this.waiting && resumeLabel(this.waiting)
    const label=resume || (this.pending?'Cancel request':this.agentMode==='connected'?'Send to agent':'Prepare prompt')
    submit.dataset.tip=label
    submit.setAttribute('aria-label',label)
    submit.classList.toggle('resume',!!resume)
    submit.innerHTML=resume || icon(this.pending?'x':'arrow-up',18)
    this.$('.ask kbd').hidden=!!resume || !!this.pending
    this.$('.ask input').readOnly=!!this.pending || !!resume
    this.$('.ask').classList.toggle('working',!!this.pending)
    const {name,detail,fast}=this.pending?.label || this.waiting?.session?.label || this.agentLabel()
    const spark=this.$('.spark')
    spark.dataset.tip=['Agent options',name,detail].filter(Boolean).join(' · ')
    spark.setAttribute('aria-description',[name,detail].filter(Boolean).join(' · '))
    spark.querySelector('.fast-badge').hidden=!fast
    this.$('.agent-name').textContent=this.providers && name!=='Copy & paste'?name:''
    this.updatePrompt()
    this.renderPages()
  },
  stopAgent(page=this.activePage) {
    page.pending?.controller.abort()
    page.pending=null
    page.waiting=null
    if (!this.dead && page===this.activePage) this.syncAgent()
  },
  agentMenu(anchor) {
    const items=[['manual','Copy & paste',this.agentMode==='manual'?'check':'clipboard']]
    const provider=this.providers?.find(p=>p.id===this.providerId)
    if (this.options.agent && (!this.providers || provider))
      items.push(['connected',provider?.name || this.options.agentName || 'Local agent',this.agentMode==='connected'?'check':'sparkles'])
    if (this.options.standalone) items.push(['agent-settings','Agent settings…','settings'])
    if (this.waiting) items.unshift(['review',resumeLabel(this.waiting),'sparkles'],['discard-request','Discard request','x'],null)
    items.push(null,['guide','How it works','circle-help'])
    this.menu(items,anchor)
  },
  requestState(ids) {
    const nodes=ids.map(id=>this.find(id))
    if (nodes.some(n=>!n || !this.canEdit([n]))) return null
    return nodes.length ? xml(this.fragment(nodes)) : this.art.getAttribute('viewBox')
  },
  async capture(prompt) {
    const nodes=inOrder(this.selected())
    if (nodes.length) {
      this.requireEdit()
      if (nodes.length>1) this.common(nodes)
      if (nodes.some(n=>n.querySelector('[data-md-locked]'))) throw Error('Select a smaller part or unlock the artwork first.')
      if (nodes.some(n=>n.querySelector('[display="none"],[visibility="hidden"]'))) throw Error('Select just the visible parts, or show the hidden layers first.')
      const frame=insideFrame(nodes[0])
      if (frame && frameBase(frame)===nodes[0]) throw Error('Select the whole mask or one of its contents to request an edit.')
    }
    const ids=nodes.map(el=>el.id)
    const art=nodes.length?this.fragment(nodes):svg('svg',{width:this.page.w,height:this.page.h,viewBox:this.art.getAttribute('viewBox')})
    if (nodes.length) trimRequest(art)
    const epoch=this.epoch, stamp=this.requestState(ids), target=artBox(art)
    const hasImages=!!art.querySelector('image')
    let png
    if (hasImages) {
      const s=Math.min(2,1200/Math.max(target.w,target.h))
      png=await imageData(await raster(xml(art),target.w*s,target.h*s))
      for (const img of art.querySelectorAll('image')) {
        img.removeAttribute('href')
        img.setAttribute('aria-label','Reference region in attached image')
      }
    }
    const request={prompt,svg:xml(art),png,hasImages,replace:ids.length>0}
    const brief=makeBrief(request)
    return {request:{...request,brief},ids,stamp,target,epoch}
  },
  capturePlacement(prompt,place) {
    // The chosen image is independent of the current selection. Keep the
    // filename, destination, surrounding drawing and original file local.
    const {width,height,png}=place
    const request={prompt:prompt||'Recreate this image as an editable SVG.',convert:true,
      svg:xml(newArt(width,height)),png,hasImages:true,replace:false}
    return {request:{...request,brief:makeBrief(request)},place:{...place,guidance:prompt},
      ids:[],stamp:this.requestState([]),target:this.pictureTarget(place),epoch:this.epoch}
  },
  async ask(prompt,place) {
    this.finishText()
    if (this.pending || this.waiting) throw Error('Finish the current request first.')
    const owner=this.activePage,manual=place?.manual || this.agentMode==='manual'
    const config=this.agentConfig(),provider=this.providers?.find(p=>p.id===config.provider)
    const task={controller:new AbortController(),label:manual?{name:'Copy & paste'}:this.agentLabel(),converting:!!place}
    this.pending=task
    this.syncAgent()
    try {
      const session=place?this.capturePlacement(prompt,place):await this.capture(prompt)
      if (owner.pending!==task) return
      session.label=task.label
      if (manual) {
        if (owner===this.activePage && !this.typing && !this.$('dialog').open && !this.$('.fill-editor')) this.manual(session)
        else owner.waiting={session}
        return
      }
      if (provider) {
        const problem=checkOptions(provider,config,session.request.hasImages)
        if (problem) throw Error(problem)
      }
      task.target=session.target
      if (owner===this.activePage) {
        this.updatePrompt()
        this.notice(place?'Converting image to SVG… You can keep editing.':
          'Working on '+(session.ids.length?'the selection':'a new drawing')+'… You can keep editing.')
      }
      const reply=await this.options.agent({...session.request,...config,signal:task.controller.signal})
      if (owner.pending!==task) return
      if (owner!==this.activePage || this.drag || this.pen || this.typing || this.$('dialog').open || this.$('.fill-editor')) {
        readReply(reply)
        owner.waiting={session,reply}
        this.notice(owner===this.activePage?'Reply ready. Choose '+resumeLabel(owner.waiting)+' when you’re ready.':owner.title+' is ready to review.')
      } else this.showReply(session,reply)
    } catch (error) {
      if (task.controller.signal.aborted) return
      if (place) {
        owner.waiting={place,guidance:prompt,error:error.message || 'The image could not be converted.'}
        this.notice(owner===this.activePage?owner.waiting.error:'Conversion failed on '+owner.title+'.')
        return
      }
      if (owner===this.activePage) throw error
      owner.error=error.message || 'The agent could not complete the request.'
      this.notice('Request failed on '+owner.title+'.')
    } finally {
      if (owner.pending===task) {
        owner.pending=null
        if (owner===this.activePage) this.syncAgent()
        else this.renderPages()
      }
    }
  },
  setAside(page,waiting) {
    page.waiting=waiting
    if (page===this.activePage) this.syncAgent()
    else this.renderPages()
    this.notice('Kept for later. Choose '+resumeLabel(waiting)+' when you’re ready.')
  },
  resumeRequest() {
    if (!this.waiting) return
    const {session,reply,draft,place,guidance,error}=this.waiting
    this.waiting=null
    this.syncAgent()
    try {
      if (error) this.placeDialog(place,guidance,error)
      else if (reply) this.showReply(session,reply)
      else this.manual(session,draft)
    } catch (error) {this.notice(error.message)}
  },
  manual(session,draft='') {
    const owner=this.activePage
    const pngName=session.place?'Source':'Selection'
    this.modal(session.place?'Convert image to SVG':'Edit with an agent',`<p>Copy this prompt to your model. ${session.request.png?'Attach the '+pngName.toLowerCase()+' PNG with it. ':''}Paste its SVG below to review the result.</p>
      <textarea class="code" aria-label="Prompt" readonly>${esc(session.request.brief)}</textarea>
      <div class="line">${button('copy-brief','copy','Copy prompt','class="secondary"','Copy prompt') }
      ${session.request.png?'<a class="secondary" download="'+pngName+'.png" href="'+session.request.png+'">'+icon('download',15)+pngName+' PNG</a>':''}
      <button type="button" class="keep-drawing secondary">Keep drawing</button></div>
      <div class="line reply-head"><h3>Agent reply</h3><button type="button" class="load-reply">${icon('folder-open',15)}Load SVG…</button></div>
      <input type="file" hidden class="reply-file" accept="image/svg+xml,.svg">
      <textarea class="code" name="reply" aria-label="Agent reply" required placeholder="Paste the complete SVG here">${esc(draft)}</textarea>`,
      'Preview',({reply})=>{this.showReply(session,reply);return false},true)
    const file=this.$('.reply-file'), area=this.$('textarea[name=reply]'), error=this.$('dialog .error')
    // Desktop downloads accept only blobs belonging to this editor.
    if (this.options.desktop && session.request.png) {
      const bytes=Uint8Array.from(atob(session.request.png.split(',')[1]),c=>c.charCodeAt(0))
      const url=URL.createObjectURL(new Blob([bytes],{type:'image/png'}))
      this.proofURLs=[url]
      this.$('dialog a[download]').href=url
    }
    // An empty dialog can simply close. The prompt is still in its field.
    this.unfinished=()=>{if (area.value.trim()) this.setAside(owner,{session,draft:area.value})}
    this.$('.load-reply').onclick=()=>file.click()
    file.onchange=async()=>{
      const svg=file.files[0]
      if (!svg) return
      try {
        if (svg.size>800000) throw Error('Choose a reply under 800 KB.')
        const value=await svg.text()
        readReply(value)
        area.value=value
        error.hidden=true
      } catch (err) {
        error.textContent=err.message
        error.hidden=false
      }
      file.value=''
    }
    this.$('.keep-drawing').onclick=()=>{
      this.unfinished=null
      this.waiting={session,draft:area.value}
      this.syncAgent()
      this.$('dialog').close()
      this.view.focus({preventScroll:true})
    }
    this.$('[data-cmd="copy-brief"]').onclick=async e=>{
      const btn=e.currentTarget
      const area=this.$('textarea[readonly]')
      try {await navigator.clipboard.writeText(session.request.brief);btn.textContent='Copied'}
      catch {area.select();btn.textContent='Press Ctrl+C'}
    }
  },
  clearProof() {
    for (const url of this.proofURLs||[]) URL.revokeObjectURL(url)
    this.proofURLs=null
  },
  showReply(session,reply) {
    const owner=this.activePage
    const art=readReply(reply)
    const result=xml(art)
    if (session.place) session=this.reviewPlacement(session)
    this.checkTarget(session)
    // The surrounding drawing is composed locally, after the reply arrives.
    // Preview and Apply use the same insertion code and coordinate transforms.
    const preview=this.art.cloneNode(true)
    this.insertReply(preview,session,art)
    const views=session.place?{'In drawing':xml(preview),'Source image':session.request.png,'SVG only':result}:
      {'In drawing':xml(preview),Original:this.exportSVG(),'Reply only':result}
    const controls=Object.keys(views).map(k=>`<button type="button" data-proof="${k}">${k}</button>`).join('')
    const hint=session.place?.fallback?'The destination layer is unavailable. Place the vectors on the page as a new group.':
      session.place?'Place the vectors as a new editable group.':
      session.ids.length?'Replace only the original selection.':'Add this artwork to the canvas.'
    this.modal(session.place?'Review conversion':'Review agent edit',`<p class="proof-prompt">${esc(session.request.prompt)}</p>
      <div class="line proof-tabs">${controls}${session.place?'<button type="button" class="edit-guidance">Edit guidance</button>':''}</div>
      <img class="proof" alt="Preview of the proposed SVG">
      <p class="hint">${hint} One undo restores the previous version.</p>`,
      session.place?'Place SVG':'Apply edit',()=>{
        this.applyReply(session,result)
        this.unfinished=null
        if (!session.place) this.$('.ask input').value=''
        queueMicrotask(()=>this.view.focus({preventScroll:true}))
      },true)
    this.unfinished=()=>this.setAside(owner,{session,reply})
    this.proofURLs=[]
    if (session.place) this.$('.edit-guidance').onclick=()=>this.placeDialog(session.place,session.place.guidance)
    if (this.options.standalone) {
      const later=document.createElement('button')
      later.type='button'
      later.textContent='Review later'
      later.onclick=()=>this.$('dialog').close()
      this.$('dialog .actions').prepend(later)
    }
    const buttons=[...this.root.querySelectorAll('[data-proof]')],image=this.$('dialog .proof')
    for (const button of buttons) {
      const view=views[button.dataset.proof],source=view===session.request.png
      const url=source?view:URL.createObjectURL(svgBlob(view))
      if (!source) this.proofURLs.push(url)
      button.onclick=()=>{
        for (const b of buttons) b.setAttribute('aria-pressed',b===button)
        image.alt=button.dataset.proof
        image.src=url
      }
    }
    buttons[0].click()
  },
  checkTarget({ids,stamp,epoch}) {
    if (epoch!==this.epoch || this.requestState(ids)!==stamp)
      throw Error('The requested artwork changed. Nothing was overwritten. Select it again and send a fresh request.')
    const nodes=ids.map(id=>this.find(id))
    if (nodes.length>1) this.common(nodes)
    if (nodes.some(n=>n.querySelector('[data-md-locked]'))) throw Error('Unlock the parts or request a smaller selection.')
    const frame=insideFrame(nodes[0])
    if (frame && frameBase(frame)===nodes[0]) throw Error('The selection is now a mask outline. Request a new edit.')
  },
  insertReply(root,{ids,target,place},result) {
    if (place) {
      const name=place.file.name?.replace(/\.[^.]+$/,'') || 'Converted image'
      return this.insert(this.placedVector(result,name,target),place,root)
    }
    const vb=artBox(result)
    const nodes=ids.map(id=>root.getElementById(id)), first=nodes[0],parent=first?.parentNode||root
    const pieces=list(result)
    const single=pieces.length===1
    const preserve=nodes.length===1
    // Reuse the edited part ID. Keep returned descendant IDs where possible,
    // while giving new definitions their own IDs so shared paints are safe.
    const oldIDs=new Set(nodes.flatMap(node=>[node,...node.querySelectorAll('[id]')].map(n=>n.id)))
    if (preserve) oldIDs.delete(first.id)
    remap(result,(id,node)=>{
      if (preserve && single && node===pieces[0]) return first.id
      if (oldIDs.has(id) && !node.closest('defs')) return id
      return this.fresh()
    })
    const el=single?pieces[0]:svg('g',{'aria-label':preserve?nameOf(first):'Agent drawing'},...pieces)
    adoptDefs(root,result)
    for (const prop of ['fill','stroke','stroke-width','stroke-linecap','stroke-linejoin','font-family','font-size','fill-rule','opacity','filter','clip-path','mask']) {
      if (result.hasAttribute(prop) && !el.hasAttribute(prop)) el.setAttribute(prop,result.getAttribute(prop))
    }
    const m=matrix(parent,root).inverse().translate(target.x,target.y).scale(target.w/vb.w,target.h/vb.h).translate(-vb.x,-vb.y)
    setMatrix(el,m.multiply(localMatrix(result)).multiply(localMatrix(el)))
    if (first) {
      if (preserve) for (const attr of first.attributes) {
        if (attr.name==='id' || attr.name==='aria-label' || attr.name.startsWith('data-') && !attr.name.startsWith('data-md-')) el.setAttribute(attr.name,attr.value)
      }
      first.before(el)
      nodes.forEach(node=>node.remove())
    } else parent.append(el)
    ensureIds(el,()=>this.fresh())
    return el
  },
  applyReply(session,input) {
    this.checkTarget(session)
    const result=readReply(input)
    const ok=this.edit(session.place?'Place SVG':'Agent edit',()=>{
      const el=this.insertReply(this.art,session,result)
      if (!session.place) {
        this.select([el],false)
        this.tool='select'
      }
    })
    if (!ok) throw Error('The agent edit could not be applied.')
  }
}
