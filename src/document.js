import {svg, xml, attrs, newArt, artBox, parseArt, ensureIds, list, matrix, localMatrix, setMatrix, moveTo, inOrder,
  inherited, defs, remap, frameType, contents, insideFrame, frameBase, collectRefs, clamp, round, drawable,maxSVG} from './svg.js'
import {booleanResult,operations,unionBox,bounds} from './paths.js'
import {layoutText,minimumFrame,setTextFrame} from './text-layout.js'

export const documentMethods = {
  fresh(art=this.art) {
    let next
    do next='md'+(++this.serial)
    while (art?.getElementById(next))
    return next
  },
  find(id) { return id ? this.art.getElementById(id) : null },
  selected() { return this.selection.map(id=>this.find(id)).filter(Boolean) },
  box(els=this.selected()) { return unionBox(els,this.art) },
  locked(el) { return !!el?.closest('[data-md-locked]') },
  visible(el) { return !el.closest('[display="none"], [visibility="hidden"]') },
  useArt(art) {
    this.art=art
    ensureIds(art,()=>this.fresh())
    this.page=artBox(art)
    this.$('.paper').replaceChildren(art)
    this.$('.paper').classList.toggle('transparent',this.transparent)
  },
  // Blank, markup, File/Blob and readable streams share a single loading path.
  async load(input = null, options={}) {
    const token=++this.loadToken,owner=this.activePage
    const name=options.name || input?.name
    if (input?.getReader) input=await new Response(input).text()
    else if (input?.text) input=await input.text()
    if (token!==this.loadToken || this.dead || owner!==this.activePage) return
    const art = input===null ? newArt(options.width || 1200,options.height || 900) : parseArt(input)
    this.openPage(art,name,{add:options.addPage})
  },
  exportSVG() { return xml(this.art) },
  snapshot() {
    return {svg:this.current,ids:[...this.selection],nodeSelection:this.nodeSelection,builderScope:this.builderScope,
      inside:this.inside,group:this.focusGroup}
  },
  restore(state) {
    const previous=this.art.getAttribute('viewBox')
    this.useArt(new DOMParser().parseFromString(state.svg,'image/svg+xml').documentElement)
    this.current=state.svg
    if (state.title!==undefined) this.title=state.title
    this.inside=state.inside
    this.focusGroup=state.group
    this.select(state.ids.map(id=>this.find(id)),false)
    if (this.tool==='node') this.nodeSelection=state.nodeSelection
    if (this.tool==='builder') this.builderScope=state.builderScope
    if (previous!==this.art.getAttribute('viewBox')) this.fit()
    this.refresh()
  },
  change(kind) {
    this.host.dispatchEvent(new CustomEvent('moondraw-change',{detail:{kind}}))
    this.options.onChange?.(this.current,{name:this.title,kind})
  },
  commit(label,before) {
    // New definitions can introduce shapes of their own (for example the
    // circle in a clipPath). Assign IDs before the first snapshot so that
    // restore, save and reload all serialize the same document.
    ensureIds(this.art,()=>this.fresh())
    this.current=this.exportSVG()
    if (this.current===before.svg && before.title===undefined) { this.refresh(); return false }
    if (this.current.length>maxSVG/3 && new Blob([this.current]).size>maxSVG) {
      this.restore(before)
      this.notice('That would take the SVG over 24 MB. Use a smaller picture.')
      return false
    }
    this.undoStack.push({...before,label})
    this.redoStack=[]
    // Keep history bounded even when photographs are embedded.
    let budget=48*1024*1024
    for (let i=this.undoStack.length-1;i>=0;i--) {
      budget-=this.undoStack[i].svg.length
      if ((budget<0 && i<this.undoStack.length-1) || this.undoStack.length-i>120) {
        this.undoStack.splice(0,i+1)
        break
      }
    }
    this.inside=this.find(this.inside)?.id || null
    this.focusGroup=this.find(this.focusGroup)?.id || null
    this.refresh()
    this.change(label)
    return true
  },
  edit(label,fn) {
    this.finishText()
    const before=this.snapshot(),title=this.title
    try { fn() }
    catch (err) {
      this.title=title
      if (this.exportSVG()!==before.svg) this.restore(before)
      this.notice(err.message || 'Unable to edit the drawing.')
      return false
    }
    // Only a rename belongs in title history. Undoing artwork after a save
    // should keep the filename the user chose.
    if (this.title!==title) before.title=title
    return this.commit(label,before)
  },
  undo(redo=false) {
    this.finishText()
    this.cancelGesture()
    const src=redo ? this.redoStack : this.undoStack
    const dest=redo ? this.undoStack : this.redoStack
    if (!src.length) return
    const last=src.pop()
    const reverse={...this.snapshot(),label:last.label}
    if (last.title!==undefined) reverse.title=this.title
    dest.push(reverse)
    this.restore(last)
    this.change(redo?'redo':'undo')
  },
  select(nodes,update=true) {
    const unique=[...new Set(nodes.filter(el=>el && el!==this.art && this.art.contains(el)))]
    this.selection=unique.filter(el=>!unique.some(other=>other!==el && other.contains(el))).map(el=>el.id)
    this.builderScope=null
    this.nodeIndex=null
    for (const node of unique) {
      for (let p=node.parentElement;p && p!==this.art;p=p.parentElement) if (p.id) this.expanded.add(p.id)
    }
    if (update) this.refresh()
  },
  pick(node,add=false,update=true) {
    // Picking the folder itself (or a layer outside it) ends child editing
    // so the next canvas drag uses the selection shown in Layers.
    const group=this.find(this.focusGroup)
    if (node && group && (node===group || !group.contains(node))) this.focusGroup=null
    if (!node) this.select([],update)
    else if (!add) this.select([node],update)
    else if (this.selection.includes(node.id)) this.select(this.selected().filter(el=>el!==node),update)
    else this.select([...this.selected().filter(el=>!node.contains(el) && !el.contains(node)),node],update)
  },
  canEdit(els=this.selected()) {
    return els.length>0 && els.every(el=>el && !this.locked(el) && this.visible(el))
  },
  requireEdit(els=this.selected()) {
    if (!this.canEdit(els)) throw Error('Select visible, unlocked artwork first.')
  },
  common(els=this.selected()) {
    this.requireEdit(els)
    const parent=els[0].parentNode
    if (!els.every(n=>n.parentNode===parent) || frameType(parent) || parent.localName==='mask')
      throw Error('Choose objects on the same level in Layers.')
    return parent
  },
  selectAll() {
    if (this.nodePath()) {
      this.nodeSelection=this.handles.filter(h=>!h.handle).map(h=>[h.i,h.j])
      return this.refresh()
    }
    const root=contents(this.find(this.inside)) || this.find(this.focusGroup) || this.art
    this.select(list(root).filter(el=>this.canEdit([el])))
  },
  baselines(els=this.selected()) {
    return els.map(el=>({el, parent:matrix(el.parentNode,this.art), old:localMatrix(el)}))
  },
  transform(baselines, m) {
    for (const {el,parent,old} of baselines) setMatrix(el,parent.inverse().multiply(m).multiply(parent).multiply(old))
  },
  move(dx,dy,els=this.selected()) {
    this.edit('Move',()=>{
      this.requireEdit(els)
      this.transform(this.baselines(els),new DOMMatrix().translate(dx,dy))
    })
  },
  transformField(key,value) {
    const b=this.box()
    if (!b || !Number.isFinite(value)) return
    if (key==='x' || key==='y') return this.move(key==='x'?value-b.x:0,key==='y'?value-b.y:0)
    this.edit(key==='angle'?'Rotate':'Resize',()=>{
      this.requireEdit()
      let m=new DOMMatrix()
      if (key==='angle') {
        const old=this.angle()
        m=m.translate(b.cx,b.cy).rotate(value-old).translate(-b.cx,-b.cy)
      } else {
        if (value<=0 || !b[key]) throw Error('Use a positive size.')
        const f=clamp(value/b[key],.0001,10000)
        const el=this.textTarget(),frame=el && minimumFrame(el)
        if (frame && !this.ratio) {
          // The inspector uses document axes. A rotated box can still be
          // reflowed along its own axes using its on-canvas handles.
          const pose=matrix(el,this.art)
          if (Math.abs(pose.b)+Math.abs(pose.c)<1e-8 && pose.a>0 && pose.d>0) {
            frame[key]=value/(key==='w'?pose.a:pose.d)
            setTextFrame(el,frame)
            layoutText(this,el)
            return
          }
        }
        m=m.translate(b.x,b.y).scale(this.ratio||key==='w'?f:1,this.ratio||key==='h'?f:1).translate(-b.x,-b.y)
      }
      this.transform(this.baselines(),m)
    })
  },
  angle() {
    if (this.selection.length!==1) return 0
    const m=matrix(this.selected()[0],this.art)
    return round(Math.atan2(m.b,m.a)*180/Math.PI,2)
  },
  flip(axis) {
    this.edit('Flip',()=>{
      this.requireEdit()
      const b=this.box()
      this.transform(this.baselines(),new DOMMatrix().translate(b.cx,b.cy).scale(axis==='x'?-1:1,axis==='y'?-1:1).translate(-b.cx,-b.cy))
    })
  },
  align(key) {
    this.edit('Align',()=>{
      this.requireEdit()
      const dest=this.selection.length===1?this.page:this.box()
      const horizontal=['x','cx','r'].includes(key)
      for (const el of this.selected()) {
        const delta=dest[key]-bounds(el,this.art)[key]
        this.transform(this.baselines([el]),new DOMMatrix().translate(horizontal?delta:0,horizontal?0:delta))
      }
    })
  },
  group() {
    this.edit('Group',()=>{
      const els=inOrder(this.selected()), parent=this.common(els)
      const group=svg('g',{id:this.fresh(),'aria-label':'Group'})
      parent.insertBefore(group,els.at(-1))
      group.append(...els)
      this.select([group],false)
    })
  },
  ungroup() {
    this.edit('Ungroup',()=>{
      const els=this.selected()
      this.common(els)
      const children=[]
      for (const group of els) {
        if (group.localName!=='g' || frameType(group)) throw Error('Choose a group or use Release mask.')
        for (const d of group.querySelectorAll(':scope > defs')) defs(this.art).append(...d.children)
        for (const el of list(group)) {
          for (const k of ['fill','stroke','fill-rule','stroke-width','font-family','font-size','stroke-linecap','stroke-linejoin']) {
            if (!el.hasAttribute(k) && group.hasAttribute(k)) el.setAttribute(k,group.getAttribute(k))
          }
          if (group.hasAttribute('opacity')) el.setAttribute('opacity',Number(group.getAttribute('opacity'))*Number(el.getAttribute('opacity')||1))
          moveTo(el,group.parentNode,this.art,group)
          children.push(el)
        }
        group.remove()
      }
      this.select(children,false)
    })
  },
  reorder(key) {
    this.edit('Arrange',()=>{
      const els=inOrder(this.selected()),parent=this.common(els)
      if (key==='front') parent.append(...els)
      if (key==='back') list(parent)[0].before(...els)
      if (key==='raise') for (const el of els.reverse()) {
        const next=el.nextElementSibling
        if (next && !els.includes(next) && drawable.includes(next.localName)) next.after(el)
      }
      if (key==='lower') for (const el of els) {
        const prev=el.previousElementSibling
        if (prev && !els.includes(prev) && drawable.includes(prev.localName)) prev.before(el)
      }
    })
  },
  boolean(op) {
    this.edit(operations[op],()=>{
      const els=inOrder(this.selected())
      this.requireEdit(els)
      if (op!=='convert') this.common(els)
      const pieces=booleanResult(els,op)
      if (op==='convert') els.forEach((el,i)=>el.replaceWith(pieces[i]))
      else {
        els[0].before(...pieces)
        for (const el of els) el.remove()
      }
      for (const piece of pieces) if (!piece.id) piece.id=this.fresh()
      this.select(pieces,false)
    })
  },
  remove() {
    if (this.tool==='node' && this.nodeIndex) return this.deleteNode()
    this.edit('Delete',()=>{
      this.requireEdit()
      for (const el of this.selected()) {
        const frame=insideFrame(el)
        if (frame && frameBase(frame)===el) this.unpack(frame)
        el.remove()
      }
      this.select([],false)
      this.tidy()
    })
  },
  duplicate() {
    this.edit('Duplicate',()=>{
      const els=inOrder(this.selected())
      this.common(els)
      const clones=els.map(el=>{
        const copy=el.cloneNode(true)
        remap(copy,()=>this.fresh())
        el.after(copy)
        return copy
      })
      this.transform(this.baselines(clones),new DOMMatrix().translate(14/this.scale,14/this.scale))
      this.select(clones,false)
    })
  },
  fragment(nodes=this.selected()) {
    if (!nodes.length) throw Error('Select artwork first.')
    const b=unionBox(nodes,this.art,true), fragment=newArt(Math.max(1,b.w),Math.max(1,b.h))
    fragment.setAttribute('viewBox',[b.x,b.y,Math.max(1,b.w),Math.max(1,b.h)].map(n=>round(n,6)).join(' '))
    for (const el of inOrder(nodes)) {
      const copy=el.cloneNode(true)
      for (const k of ['fill','stroke','stroke-width','stroke-linecap','stroke-linejoin','fill-rule','font-family','font-size','font-weight','color']) {
        if (!copy.hasAttribute(k)) attrs(copy,{[k]:inherited(el,k,null)})
      }
      setMatrix(copy,matrix(el,this.art))
      fragment.append(copy)
    }
    collectRefs(fragment,this.art)
    return fragment
  },
  copy(cut=false) {
    if (!this.selection.length) return
    this.clipboard=xml(this.fragment())
    navigator.clipboard?.writeText(this.clipboard).catch(()=>{})
    if (cut) this.remove()
    else this.notice('Copied selection as SVG')
  },
  paste(markup=this.clipboard) {
    if (!markup) return this.notice('Copy artwork or paste a picture with Ctrl+V.')
    this.edit('Paste',()=>{
      const fragment=parseArt(markup), box=artBox(fragment)
      remap(fragment,()=>this.fresh())
      const children=list(fragment)
      if (!children.length) throw Error('There is no artwork to paste.')
      for (const d of fragment.querySelectorAll(':scope > defs')) defs(this.art).append(...d.children)
      const near=box.x<this.page.r && box.r>this.page.x && box.y<this.page.b && box.b>this.page.y
      const m=near ? new DOMMatrix().translate(12/this.scale,12/this.scale) :
        new DOMMatrix().translate(this.page.cx-box.cx,this.page.cy-box.cy)
      for (const el of children) {
        setMatrix(el,m.multiply(localMatrix(el)))
        this.insert(el)
      }
      this.select(children,false)
    })
  },
  insert(node,{inside,focusGroup}=this,root=this.art) {
    // A conversion can finish after the artist has left the original group.
    // Resolve its destination in either the preview copy or the live drawing.
    const live=root===this.art
    ensureIds(node,()=>this.fresh(root))
    const target=inside && root.getElementById(inside)
    let parent=focusGroup?root.getElementById(focusGroup):root
    if (inside && !target || !parent) throw Error('The destination layer no longer exists.')
    if (target) {
      this.requireEdit([target])
      parent=this.clipContents(target,live)
    }
    if (parent!==root) {
      this.requireEdit([parent])
      setMatrix(node,matrix(parent,root).inverse().multiply(localMatrix(node)))
    }
    parent.append(node)
    if (live) this.select([node],false)
    return node
  },
  add(node,label) { return this.edit(label,()=>this.insert(node)) },
  displayStyle(el=this.selected()[0]) {
    const opacity=el ? el.getAttribute('opacity')??1 : this.style.opacity
    if (frameType(el)==='clip') el=frameBase(el)
    const get=(k,v)=>el ? inherited(el,k,v):this.style[k]??v
    let fill=get('fill','#000000')
    // Group fills are painted on the editable children. Reopening a shared
    // gradient on the group should offer those same stops.
    if (el?.localName==='g') {
      const targets=this.gradientTargets([el])
      const first=inherited(targets[0],'fill',null)
      if (first?.startsWith('url(') && targets.every(n=>inherited(n,'fill',null)===first)) fill=first
    }
    return {fill,stroke:get('stroke','none'),'stroke-width':get('stroke-width',1),opacity}
  },
  gradientTargets(nodes=this.selected()) {
    return this.paintTargets('fill',nodes).filter(n=>this.canEdit([n]))
  },
  paintTargets(k,nodes=this.selected()) {
    if (k==='opacity') return nodes
    return nodes.flatMap(node=>{
      const el=frameType(node)==='clip' ? frameBase(node):node
      if (el.localName==='image') return []
      if (el.localName!=='g') return [el]
      return [...el.querySelectorAll('rect,circle,ellipse,line,path,polygon,polyline,text,use')]
        .filter(n=>n.closest('defs')===el.closest('defs') && !this.locked(n))
    })
  },
  editPaint(label,apply) {
    if (!this.typing) return this.edit(label,apply)
    // Include paint and any new gradient definitions in the text draft.
    apply()
    this.typing.styled=true
    this.refresh()
    this.typing.input.focus({preventScroll:true})
  },
  setStyle(k,v) {
    if (!this.selection.length) {
      this.style[k]=v
      if (k==='stroke-width' && v>0 && this.style.stroke==='none') this.style.stroke='#262637'
      this.refresh()
      return
    }
    this.editPaint('Change '+k,()=>{
      this.requireEdit()
      if (!this.typing && ['rect','ellipse','pen','star','polygon','pencil','line','text'].includes(this.tool) && k in this.style)
        this.style[k]=v
      for (const item of this.paintTargets(k)) {
        attrs(item,{[k]:v})
        if (k==='stroke-width' && v>0 && inherited(item,'stroke','none')==='none') item.setAttribute('stroke','#262637')
      }
    })
  }
}
