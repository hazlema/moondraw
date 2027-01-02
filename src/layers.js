import {svg,attrs,list,moveTo,frameBase,frameType,contents,insideFrame,inOrder,nameOf,isShape,hidden,inherited} from './svg.js'

export function canContain(node) {
  return !!node && (isShape(node) || ['text','image','use'].includes(node.localName) || !!frameType(node) ||
    node.localName==='g' && list(node).length>0)
}
export function layerChildren(el) {
  if (frameType(el)) return [frameBase(el),...list(contents(el))]
  return list(el)
}
// A mask's outline and its parent row both lead to the same contents.
export function clipTarget(el) {
  const frame=insideFrame(el)
  return frame && frame!==el && frameBase(frame)===el ? frame : el
}
const alphaMask=id=>svg('mask',{id,'mask-type':'alpha',maskUnits:'userSpaceOnUse',x:'-100%',y:'-100%',width:'300%',height:'300%'})
// SVG clip paths use filled geometry. For an image, a group, or a single
// stroke, use the source's actual alpha so transparent regions stay clear.
export function liveEdge(target,id) {
  const alpha=['image','use','g','line'].includes(target.localName) ||
    ['path','polyline'].includes(target.localName) && inherited(target,'fill','black')==='none'
  const edge=alpha?alphaMask(id):svg('clipPath',{id,clipPathUnits:'userSpaceOnUse'})
  edge.append(svg('use',{href:'#'+target.id}))
  return edge
}
function makeFrame(editor, type, target) {
  const frame=svg('g',{id:editor.fresh(),'data-md-frame':type,'aria-label':nameOf(target)})
  const id=editor.fresh()
  const edge=type==='mask'?alphaMask(id):liveEdge(target,id)
  const mask=edge.localName==='mask'
  const items=svg('g',{id:editor.fresh(),'data-md-contents':'',[mask?'mask':'clip-path']:`url(#${id})`})
  frame.append(svg('defs',{},edge),items)
  target.before(frame)
  return {frame,edge,items}
}
export const layerMethods={
  // A visible base and its clipping outline share geometry. Moving or node-
  // editing the base immediately updates the clip, including after an export.
  wrapClip(target) {
    if (!canContain(target) || frameType(target)) throw Error('Select artwork to draw inside.')
    this.assertFree(target)
    const {frame,items}=makeFrame(this,'clip',target)
    items.before(target)
    return frame
  },
  clipContents(target,live=true) {
    const dest=clipTarget(target)
    const frame=frameType(dest)?dest:this.wrapClip(dest)
    if (live) {
      if (this.inside===target.id) this.inside=frame.id
      this.expanded.add(frame.id)
    }
    return contents(frame)
  },
  assertFree(el) {
    const outer=insideFrame(el.parentElement)
    if (outer && frameBase(outer)===el) throw Error('Release the mask before moving its outline to another layer.')
  },
  toggleInside() {
    if (this.inside) {
      this.finishInside()
      return
    }
    const nodes=this.selected()
    const target=nodes[0]
    if (!this.canEdit(nodes) || nodes.length!==1 || !canContain(target)) {
      this.notice('Select one visible layer to draw inside.')
      return
    }
    this.inside=clipTarget(target).id
    this.focusGroup=null
    // A swatch picked now should paint the next mark, never the outline.
    this.select([],false)
    if (['select','node','builder','zoom','hand','pipette'].includes(this.tool)) this.tool='pencil'
    this.refresh()
    this.notice('Draw inside '+nameOf(target)+' · Esc to finish')
  },
  finishInside() {
    const target=this.find(this.inside)
    this.inside=null
    this.tool='select'
    this.$('.toast').hidden=true
    this.select([target])
  },
  applyClip() {
    const [base,...children]=inOrder(this.selected())
    if (!children.length) return this.notice('Select a base shape and artwork above it.')
    this.dropLayers(children,base,'clip')
  },
  applyMask() {
    const nodes=inOrder(this.selected())
    if (nodes.length!==2) return this.notice('Select a mask above one piece of artwork.')
    this.dropLayers([nodes[1]],nodes[0],'mask')
  },
  dropLayers(sources,dest,mode) {
    this.edit(({clip:'Clip inside',mask:'Mask layer',into:'Move to group'})[mode] || 'Move layer',()=>{
      const els=inOrder(sources)
      this.requireEdit(els)
      if (this.locked(dest) && ['clip','mask','into'].includes(mode)) throw Error('Unlock the destination first.')
      if (els.some(el=>el.contains(dest))) throw Error('A layer cannot contain itself.')
      // Pulling an outline back out to a regular layer releases its contents
      // in place. Both changes are part of this single undoable drop.
      if (els.length===1 && ['root','above','below','into'].includes(mode)) {
        const outer=insideFrame(els[0].parentElement)
        if (outer && frameBase(outer)===els[0]) {
          if (outer===dest) {
            const pieces=this.unpack(outer)
            if (mode==='above') pieces.at(-1).after(els[0])
            if (mode==='below') pieces[0].before(els[0])
            this.select(els,false)
            return
          }
          if (!outer.contains(dest)) this.unpack(outer)
        }
      }
      for (const el of els) this.assertFree(el)
      let parent, before=null
      if (mode==='mask') {
        if (els.length!==1 || dest.contains(els[0])) throw Error('Use a single, separate layer as a mask.')
        this.assertFree(dest)
        const {frame,edge,items}=makeFrame(this,'mask',dest)
        moveTo(els[0],edge,this.art)
        items.append(dest)
        this.expanded.add(frame.id)
        this.select([frame],false)
      } else {
        if (mode==='clip') {
          // A child already in a folder can move out of the silhouette and
          // into its clipped contents, provided some artwork stays behind.
          const base=frameType(dest)?frameBase(dest):dest
          if (els.some(el=>base.contains(el))) {
            const moving=new Set(els)
            const remains=node=>!moving.has(node) && (node.localName!=='g' || list(node).some(remains))
            if (!remains(base)) throw Error('Leave some artwork in the group to clip to.')
          }
          parent=this.clipContents(dest)
          // After dropping an existing layer, let the next drag position it
          // without leaving Draw inside or starting a pencil stroke.
          if (this.inside===parent.parentElement.id && !this.pen && this.tool!=='node') this.tool='select'
        } else if (mode==='into') {
          parent=dest
          this.expanded.add(dest.id)
        } else if (mode==='root') {
          parent=this.art
        } else {
          this.assertFree(dest)
          parent=dest.parentNode
          before=mode==='above'?dest.nextElementSibling:dest
          while (els.includes(before)) before=before.nextElementSibling
        }
        // A layer below the group belongs behind its children. Appending
        // everything would put a background or shadow over the artwork.
        const back=mode==='into' ? list(parent)[0] || null : null
        for (const el of els) {
          const behind=back && (el.compareDocumentPosition(parent) & Node.DOCUMENT_POSITION_FOLLOWING)
          moveTo(el,parent,this.art,behind?back:before)
        }
        this.select(els,false)
      }
      this.tidy()
      // Canvas hit testing is restricted to the active group or clip. A
      // promoted selection needs to be draggable at its new level right away.
      const scope=this.find(this.inside || this.focusGroup)
      if (scope && this.selected().some(el=>el===scope || !scope.contains(el))) {
        if (this.inside) this.$('.toast').hidden=true
        this.inside=this.focusGroup=null
      }
    })
  },
  unpack(frame) {
    const nodes=list(contents(frame)), base=frameBase(frame)
    if (frameType(frame)==='mask') nodes.push(base)
    else nodes.unshift(base)
    for (const el of nodes) moveTo(el,frame.parentNode,this.art,frame)
    if (this.inside===frame.id) this.inside=null
    frame.remove()
    return nodes
  },
  tidy() {
    for (const f of [...this.art.querySelectorAll('[data-md-frame]')].reverse()) {
      if (!list(contents(f)).length) this.unpack(f)
    }
  },
  release(frame=insideFrame(this.selected()[0])) {
    this.edit('Release mask',()=>{
      if (!frameType(frame)) throw Error('Choose a clipping layer or mask.')
      this.requireEdit([frame])
      this.assertFree(frame)
      this.select(this.unpack(frame),false)
    })
  },
  layerToggle(id,action) {
    const el=this.find(id)
    if (action==='release-frame') return this.release(el)
    if (!el) return
    if (action==='expand') {
      if (this.expanded.has(id)) this.expanded.delete(id)
      else this.expanded.add(id)
      this.renderLayers()
      this.view.focus({preventScroll:true})
      return
    }
    this.edit(action==='visible'?'Toggle visibility':'Toggle lock',()=>{
      if (action==='visible') attrs(el,{display:hidden(el)?null:'none',visibility:null})
      else el.toggleAttribute('data-md-locked')
      this.select(this.selected().filter(node=>this.canEdit([node])),false)
      if (this.inside && !this.canEdit([this.find(this.inside)])) this.inside=null
      if (this.focusGroup && !this.canEdit([this.find(this.focusGroup)])) this.focusGroup=null
    })
  },
  installLayers() {
    const panel=this.$('.tree')
    panel.addEventListener('pointerenter',()=>{
      if (!this.historyTab) this.$('.status').innerHTML='<b>Layers</b>Drop on a folder to group or a shape to clip inside. Shift-drop on a thumbnail to use the dragged layer as a mask.'
    })
    panel.addEventListener('pointerleave',()=>this.updateStatus())
    let drag=null
    // Rows run front to back, the reverse of SVG paint order. In the margin
    // only root rows are anchors, even alongside an expanded folder's children.
    const rootDrop=y=>{
      let last
      for (const row of panel.querySelectorAll('[data-layer]:not([data-sub])')) {
        const el=this.find(row.dataset.layer)
        if (!el || drag.includes(el)) continue
        const r=row.getBoundingClientRect()
        if (y<r.top+r.height/2) return {row,el,mode:'above',root:true}
        last=el
      }
      if (last) return {row:panel.lastElementChild,el:last,mode:'below',root:true}
    }
    const drop=e=>{
      const row=e.target?.closest('[data-layer]')
      if (!row) return e.target===panel ? rootDrop(e.clientY) : null
      if (row.hasAttribute('data-sub') && e.clientX<row.firstElementChild.getBoundingClientRect().left)
        return rootDrop(e.clientY)
      const el=this.find(row.dataset.layer)
      if (!el || drag?.includes(el)) return null
      const r=row.getBoundingClientRect()
      const ratio=(e.clientY-r.top)/r.height
      // Names and thumbnails share a drop direction. Only an explicit
      // Shift-drop on a thumbnail uses the dragged layer as the mask.
      const group=el.localName==='g'
      const target=clipTarget(el)
      const mode=ratio < .22 ? 'above' : ratio > .78 ? 'below' :
        target.id===this.inside || target!==el ? 'clip' :
        e.shiftKey && e.target.closest('.thumb') ? 'mask' :
        group && !frameType(el) ? 'into' : canContain(el) ? 'clip' : 'above'
      // The next sibling of an expanded folder follows its entire subtree.
      let marker=row
      if (mode==='below' && this.expanded.has(el.id)) {
        while (marker.nextElementSibling && el.contains(this.find(marker.nextElementSibling.dataset.layer)))
          marker=marker.nextElementSibling
      }
      return {row:marker,el:mode==='clip'?target:el,mode}
    }
    const end=()=>{
      this.root.querySelectorAll('[data-drop]').forEach(n=>n.removeAttribute('data-drop'))
      this.$('.drag-tip').hidden=true
    }
    panel.addEventListener('dragstart',e=>{
      const row=e.target.closest('[data-layer]')
      const node=this.find(row?.dataset.layer)
      if (!node || !this.canEdit([node])) {e.preventDefault(); return}
      drag=this.selection.includes(node.id)?this.selected():[node]
      e.dataTransfer.effectAllowed='move'
      e.dataTransfer.setData('application/x-moondraw',node.id)
    })
    const highlight=e=>{
      end()
      const target=drop(e)
      if (!target) return
      const {row,mode,el}=target
      row.dataset.drop=mode
      const tip=this.$('.drag-tip')
      tip.textContent=target.root?'Move to top level':
        ({clip:frameType(el)==='mask'?'Add inside mask':'Clip inside',into:'Move into group',mask:'Use dragged layer as mask',above:'Move above',below:'Move below'})[mode]
      tip.hidden=false
      const host=this.host.getBoundingClientRect()
      tip.style.cssText=`left:${Math.min(e.clientX-host.left+12,host.width-tip.offsetWidth-8)}px;top:${e.clientY-host.top+15}px`
    }
    panel.addEventListener('dragover',e=>{
      if (!drag) return
      e.preventDefault()
      highlight(e)
    })
    panel.addEventListener('drop',e=>{
      if (!drag) return
      e.preventDefault()
      e.stopPropagation()
      const target=drop(e)
      end()
      if (target) this.dropLayers(drag,target.el,target.mode)
      drag=null
    })
    panel.addEventListener('dragend',()=>{drag=null;end()})
    panel.addEventListener('dragleave',e=>{if(!panel.contains(e.relatedTarget)) end()})
    // Touch drags start on the thumbnail so the rest of the row can scroll.
    // Chrome also skips native dragstart when Shift is held before mouse-down.
    let pointer, preventTap=false
    const targetAt=e=>({target:this.root.elementFromPoint(e.clientX,e.clientY),clientX:e.clientX,clientY:e.clientY,shiftKey:e.shiftKey})
    panel.addEventListener('pointerdown',e=>{
      preventTap=false
      if (!e.isPrimary || e.button!==0 || e.target.closest('button')) return
      if (e.pointerType==='touch' ? !e.target.closest('.thumb') : !e.shiftKey) return
      const node=this.find(e.target.closest('[data-layer]')?.dataset.layer)
      if (!this.canEdit([node])) return
      if (e.pointerType!=='touch') {
        e.preventDefault()
        e.target.setPointerCapture(e.pointerId)
      }
      pointer={id:e.pointerId,x:e.clientX,y:e.clientY,node}
    })
    panel.addEventListener('pointermove',e=>{
      if (e.pointerId!==pointer?.id) return
      if (!drag) {
        if (Math.hypot(e.clientX-pointer.x,e.clientY-pointer.y)<6) return
        panel.setPointerCapture(e.pointerId)
        drag=this.selection.includes(pointer.node.id)?this.selected():[pointer.node]
      }
      highlight(targetAt(e))
    })
    const finish=e=>{
      if (e.pointerId!==pointer?.id) return
      pointer=null
      if (!drag) return
      preventTap=true
      const target=drop(targetAt(e))
      end()
      if (target && e.type==='pointerup') this.dropLayers(drag,target.el,target.mode)
      drag=null
    }
    panel.addEventListener('pointerup',finish)
    panel.addEventListener('pointercancel',finish)
    panel.addEventListener('click',e=>{if(preventTap){preventTap=false;e.stopPropagation()}},true)
  }
}
