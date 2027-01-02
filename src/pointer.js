import {svg,pt,clamp,round,distance,offset,pointsBox,list,contents,frameType,drawable,matrix,inherited,isShape} from './svg.js'
import {pathData,asPath,asData,editGeometry,changePoint,movePoints,removePoint,simplePath,penData,baked,nearest,bounds} from './paths.js'
import {radialAttrs} from './shapes.js'
import {paintRegions,finishBuilder} from './builder.js'
import {layoutText,minimumFrame,setTextFrame,textFrame,textValue} from './text-layout.js'
import {tools} from './shell.js'

const cursors={select:'default',node:'default',text:'text',hand:'grab',zoom:'zoom-in',pipette:'copy'}
const span=(a,b)=>pt(b.x-a.x,b.y-a.y)
const constrain=(p,origin,angle)=>{
  const dx=p.x-origin.x,dy=p.y-origin.y
  const rad=Math.round(Math.atan2(dy,dx)/angle)*angle, length=Math.hypot(dx,dy)
  return pt(origin.x+length*Math.cos(rad),origin.y+length*Math.sin(rad))
}
const penNode=p=>({...p,back:pt(0,0),forward:pt(0,0)})
export const pointerMethods={
  shapePath:pathData,
  switchTool(tool) {
    this.finishText()
    if (this.pen?.length>1) this.finishPen(false)
    this.cancelGesture()
    if (this.inside && this.tool!==tool && ['rect','ellipse','pen','star','polygon','pencil','line','text'].includes(tool))
      this.select([],false)
    this.tool=tool
    if (tool==='builder') this.builderMode='merge'
    this.hover=null
    this.nodeIndex=null
    if (tool==='node' && this.selection.length>1) this.select([],false)
    this.refresh()
    if (tool==='builder' && this.builder.hint) this.notice(this.builder.hint)
  },
  cancelGesture() {
    const d=this.drag
    this.drag=null
    this.pen=null
    this.penCursor=null
    this.penTargets=null
    this.hints=[]
    if (d?.before && d.changed) this.restore(d.before)
    else if (d?.kind==='node') this.nodeSelection=d.before.nodeSelection
    if (d?.kind==='guide') {this.guides=d.old;this.renderGrid()}
    if (this.art) this.renderOverlay()
  },
  hit(target,deep=false) {
    if (!target || !this.art.contains(target) || target===this.art) return null
    const node=target.closest(drawable.join(','))
    if (!node || !this.canEdit([node])) return null
    if (deep) return node
    const scope=this.inside ? contents(this.find(this.inside)) : this.find(this.focusGroup) || this.art
    if (!scope) return null
    if (!scope.contains(node)) return null
    let el=node
    while (el && el.parentNode!==scope) {
      if (this.selection.includes(el.id)) return el
      el=el.parentElement
    }
    return el
  },
  pointerTarget(e,pixel) {
    const deep=e.ctrlKey || e.metaKey || this.tool==='node'
    if (!deep && !e.shiftKey) {
      const text=this.textTarget(),frame=text && textFrame(text)
      if (frame) {
        const q=matrix(text,this.art).inverse().transformPoint(this.world(pixel))
        if (q.x>=frame.x && q.x<=frame.r && q.y>=frame.y && q.y<=frame.b) return text
      }
    }
    // Neither hidden contents nor the interior of an unfilled outline
    // receive SVG pointer events. Keep both draggable when selected.
    const b=this.clippedBox
    if (b && !deep && !e.shiftKey && pixel.x>=b.x && pixel.x<=b.r && pixel.y>=b.y && pixel.y<=b.b)
      return this.find(this.selection[0])
    return this.hit(e.target,deep)
  },
  handleAt(p,touch=false) {
    let best, radius=touch?12:6.5
    for (const h of this.handles) {
      const d=distance(h,p)
      // Anchors are drawn on top of coincident control handles.
      if (d<radius || d===radius && best?.handle && !h.handle) {
        best=h
        radius=d
      }
    }
    return best
  },
  nodePath() {
    if (this.tool!=='node' || this.selection.length!==1) return null
    const el=this.find(this.selection[0])
    return isShape(el) && this.canEdit([el])?el:null
  },
  segmentAt(pixel) {
    if (this.selection.length!==1 || !this.handles.length) return null
    const [el]=this.selected()
    if (!el || !isShape(el) || !this.canEdit([el])) return null
    // Use document coordinates for both the hit radius and the visible arc length.
    const hit=nearest(baked(el,this.art),this.world(pixel))
    if (!hit || hit.distance*this.scale>6 || hit.time<=0 || hit.time>=1) return null
    return {el,hit}
  },
  guideAt(p) {
    if (!this.rulers) return null
    const i=this.guides.findIndex(g=>Math.abs(this.screen(pt(g.value,g.value))[g.axis]-p[g.axis])<3)
    if (i!==-1) return {i,axis:this.guides[i].axis}
    if (p.x<this.rulerSize()) return {i:-1,axis:'x'}
    if (p.y<this.rulerSize()) return {i:-1,axis:'y'}
    return null
  },
  installPointer() {
    const v=this.view
    this.installPinch()
    v.addEventListener('wheel',e=>{
      e.preventDefault()
      if (this.drag) return
      if (e.shiftKey || Math.abs(e.deltaX)>Math.abs(e.deltaY)) {
        this.pan.x-=e.deltaX||e.deltaY
        if (e.deltaX) this.pan.y-=e.deltaY
        this.fitted=false
        this.renderView()
      } else this.zoom(Math.exp(-clamp(e.deltaY*(e.deltaMode?16:1),-200,200)*.002),this.local(e))
    },{passive:false})
    v.addEventListener('contextmenu',e=>{
      e.preventDefault()
      const el=this.hit(e.target,e.ctrlKey)
      if (el && !this.selection.includes(el.id)) this.select([el])
      this.run('context',null,e)
    })
    const safe=fn=>e=>{
      try { fn.call(this,e) }
      catch (err) { this.cancelGesture(); this.notice(err.message); console.error(err) }
    }
    v.addEventListener('pointerdown',safe(this.pointerDown))
    v.addEventListener('pointermove',safe(this.pointerMove))
    v.addEventListener('pointerup',safe(this.pointerUp))
    v.addEventListener('pointercancel',()=>this.cancelGesture())
    v.addEventListener('lostpointercapture',e=>{if(this.drag?.pointer===e.pointerId) this.cancelGesture()})
    v.addEventListener('pointerleave',()=>{
      if (this.drag) return
      if (this.builder) this.builder.hot=null
      this.hover=null
      this.hints=[]
      this.renderOverlay()
    })
    const modifier=e=>{
      if (e.key!=='Alt' || !this.builder?.hot || this.drag || e.repeat) return
      this.builder.alt=e.altKey
      this.renderOverlay()
    }
    for (const type of ['keydown','keyup']) window.addEventListener(type,modifier,{signal:this.events.signal})
    v.addEventListener('dblclick',safe(this.doubleClick))
  },
  installPinch() {
    const view=this.view, fingers=new Map()
    let pinch
    const measure=()=>{
      const [a,b]=fingers.values()
      return {center:pt((a.x+b.x)/2,(a.y+b.y)/2),span:Math.max(2,distance(a,b))}
    }
    const handle=e=>{
      if (e.pointerType!=='touch') return
      if (e.type==='pointerdown') {
        if (e.target.closest('button,.text-input')) return
        fingers.set(e.pointerId,this.local(e))
        if (fingers.size<2) return
        view.setPointerCapture(e.pointerId)
        if (fingers.size===2) {
          // The first finger may already have started a mark. Rewind it
          // before navigating and retain any earlier, unfinished pen nodes.
          const pen=this.pen?.slice(0,this.drag?.kind==='pen'?-1:undefined)
          this.cancelGesture()
          if (pen?.length) {this.pen=pen;this.penTargets=this.snapTargets()}
          const {center,span}=measure()
          pinch={world:this.world(center),span,scale:this.scale}
        }
      } else if (e.type==='pointermove') {
        if (fingers.has(e.pointerId)) fingers.set(e.pointerId,this.local(e))
        if (pinch && fingers.size===2) {
          const {center,span}=measure()
          this.scale=clamp(pinch.scale*span/pinch.span,.001,64)
          this.pan=pt(center.x-(pinch.world.x-this.page.x)*this.scale,center.y-(pinch.world.y-this.page.y)*this.scale)
          this.fitted=false
          this.renderView()
        }
      } else fingers.delete(e.pointerId)
      if (pinch) {
        e.preventDefault()
        e.stopImmediatePropagation()
        if (!fingers.size) pinch=null
      }
    }
    for (const type of ['pointerdown','pointermove','pointerup','pointercancel'])
      view.addEventListener(type,handle,true)
  },
  pointerDown(e) {
    if (e.button===2 || this.drag || e.target.closest('button') || !e.isPrimary) return
    e.preventDefault()
    this.closePopup()
    this.view.focus({preventScroll:true})
    const pixel=this.local(e), p=this.world(pixel)
    const handle=this.handleAt(pixel,e.pointerType==='touch')
    const begin=(kind,data={})=>{
      this.view.setPointerCapture(e.pointerId)
      this.drag={kind,pointer:e.pointerId,start:pixel,p,...data}
      this.hover=null
      if (this.builder) this.builder.hot=null
      this.hints=[]
      return this.drag
    }
    if (e.button===1 || this.space || this.tool==='hand') {
      begin('pan',{pan:{...this.pan}})
      this.view.style.cursor='grabbing'
      return
    }
    if (this.typing) {
      this.finishText()
      return
    }
    const guide=this.guideAt(pixel)
    if (guide && !handle && (this.tool==='select' || pixel.x<this.rulerSize() || pixel.y<this.rulerSize())) {
      const d=begin('guide',{...guide,old:structuredClone(this.guides)})
      if (guide.i<0) d.i=this.guides.push({axis:guide.axis,value:p[guide.axis]})-1
      return
    }
    if (this.tool==='zoom') {this.zoom(e.altKey?.66667:1.5,pixel);return}
    const target=this.pointerTarget(e,pixel)
    if (this.tool==='builder') {
      const map=this.builder.map
      if (e.shiftKey || !map) {
        const toast=this.$('.toast')
        if (toast.textContent===this.builder.hint) toast.hidden=true
        begin('marquee',{target,add:e.shiftKey})
      } else {
        const d=begin('builder',{map,painted:new Set(),remove:e.altKey || this.builderMode==='remove'})
        paintRegions(d,[p])
        this.renderOverlay()
      }
      return
    }
    if (this.tool==='pipette') {
      const hit=this.hit(e.target,true)
      if (hit) this.setStyle(this.paintTarget,inherited(hit,e.shiftKey?'stroke':'fill','#000000'))
      return
    }
    if (handle && ['select','node','text'].includes(this.tool) && this.canEdit()) {
      const els=this.selected()
      if (handle.kind==='node') {
        const el=els[0],index=[handle.i,handle.j],before=this.snapshot()
        // Pressing a selected node starts a possible group drag. Only
        // collapse or toggle the selection if the press ends as a click.
        let clickSelection
        if (!handle.selected) this.nodeSelection=e.shiftKey?[...this.nodeSelection,index]:[index]
        else if (!handle.handle) clickSelection=e.shiftKey?
          this.nodeSelection.filter(([i,j])=>i!==handle.i || j!==handle.j):[index]
        begin('node',{handle,el,clickSelection,geometry:editGeometry(el),inverse:matrix(el,this.art).inverse(),before,targets:this.snapTargets(els)})
        this.renderOverlay()
      } else if (handle.kind==='reflow') {
        const el=els[0]
        begin('reflow',{el,handle,box:textFrame(el),minHeight:minimumFrame(el).h,value:textValue(el),
          inverse:matrix(el,this.art).inverse(),before:this.snapshot(),targets:this.snapTargets(els)})
      } else begin(handle.kind,{handle,box:this.box(),base:this.baselines(),before:this.snapshot(),targets:this.snapTargets(els)})
      return
    }
    const path=this.nodePath()
    if (path && this.handles.length) {
      // Delay picking a different object until pointer-up. A box can start
      // over the path's fill, another object or the empty canvas.
      const anchors=this.handles.filter(h=>!h.handle)
      begin('node-marquee',{target,anchors,add:e.shiftKey,geometry:editGeometry(path)})
      return
    }
    if (this.tool==='select' || this.tool==='node') {
      if (target) {
        if (e.shiftKey || !this.selection.includes(target.id)) this.pick(target,e.shiftKey)
        if (this.selection.includes(target.id)) begin('move',{target,box:this.box(),base:this.baselines(),before:this.snapshot(),targets:this.snapTargets(this.selected())})
      } else {
        if (!e.shiftKey) this.select([])
        begin('marquee',{add:e.shiftKey,deep:e.ctrlKey || e.metaKey})
      }
      return
    }
    // Freehand strokes follow the stylus. Avoid walking every curve in
    // the document and rebuilding snapping candidates before each stroke.
    if (this.tool==='pencil') {
      begin('draw',{points:[p],trace:'M'+round(p.x)+','+round(p.y),tool:this.tool})
      return
    }
    const targets=this.penTargets || this.snapTargets()
    const snapped=this.snapPoint(p,targets,e.altKey)
    if (this.tool==='text') {
      const hit=target?.localName==='text'?target:this.hit(e.target,true)
      const el=hit?.localName==='text' && (!this.inside || contents(this.find(this.inside))?.contains(hit))?hit:null
      begin('text-box',{p:snapped,targets,el})
      return
    }
    if (this.tool==='pen') {
      this.penTargets=targets
      if (!this.pen) this.pen=[]
      if (this.pen.length>=3 && distance(this.screen(this.pen[0]),pixel)<9) { this.finishPen(true);return }
      if (this.pen.length && distance(this.screen(this.pen.at(-1)),pixel)<2.5) {this.finishPen(false);return}
      this.pen.push(penNode(snapped))
      this.penCursor=null
      begin('pen',{p:snapped})
      this.renderOverlay()
      return
    }
    // Start with the values visible in the toolbar, including a reselected
    // shape's settings when drawing another shape of the same kind.
    const {radius,tips,sides,inner}=this.selectedShape() || this
    begin('draw',{p:snapped,targets,tool:this.tool,radius,tips,sides,inner})
  },
  pointerMove(e) {
    const pixel=this.local(e), p=this.world(pixel), d=this.drag
    this.$('.coords').textContent=`X  ${round(p.x,1)}    Y  ${round(p.y,1)}`
    if (!d) {
      const handle=this.handleAt(pixel)
      const guide=this.tool==='select' && this.guideAt(pixel)
      this.view.style.cursor=this.space?'grab':handle?.cursor || (guide ? guide.axis==='x'?'ew-resize':'ns-resize' : cursors[this.tool] || 'crosshair')
      if (this.tool==='builder') {
        const work=this.builder
        const hot=!this.space && !e.shiftKey && work.map?.at(p)
        if (work.hot!==hot || work.alt!==e.altKey) {
          work.hot=hot
          work.alt=e.altKey
          this.renderOverlay()
        }
        return
      }
      const hit=!handle && ['select','node'].includes(this.tool) && this.pointerTarget(e,pixel)
      if (this.pen?.length) {
        this.penCursor=this.snapPoint(p,this.penTargets,e.altKey)
        this.renderOverlay()
      }
      if (this.hover!==hit?.id) {
        this.hover=hit?.id
        this.renderOverlay()
      }
      return
    }
    if (d.pointer!==e.pointerId || !d.changed && distance(pixel,d.start)<2) return
    d.changed=true
    if (d.kind==='builder') {
      const points=(e.getCoalescedEvents?.() || []).map(sample=>this.world(this.local(sample)))
      points.push(p)
      if (paintRegions(d,points)) this.renderOverlay()
      return
    }
    if (d.kind==='pan') {
      this.pan=pt(d.pan.x+pixel.x-d.start.x,d.pan.y+pixel.y-d.start.y)
      this.fitted=false
      this.renderView()
      return
    }
    if (d.kind==='guide') {
      this.guides[d.i].value=round(p[d.axis],1)
      this.renderGrid()
      return
    }
    if (d.kind==='move') {
      const delta=span(d.p,p)
      if (e.shiftKey) delta[Math.abs(delta.x)>Math.abs(delta.y)?'y':'x']=0
      const b=offset(d.box,delta.x,delta.y), snapped=this.snapBox(b,d.targets,e.altKey)
      if (e.shiftKey) {
        const axis=Math.abs(delta.x)>Math.abs(delta.y)?'x':'y'
        snapped[axis==='x'?'dy':'dx']=0
        this.hints=this.hints.filter(h=>h.axis===axis)
      }
      this.transform(d.base,new DOMMatrix().translate(delta.x+snapped.dx,delta.y+snapped.dy))
    }
    if (d.kind==='marquee') d.area=pointsBox([d.p,p])
    if (d.kind==='text-box') d.area=pointsBox([d.p,this.snapPoint(p,d.targets,e.altKey)])
    if (d.kind==='reflow') {
      const {col,row}=d.handle,b=d.box
      const q=d.inverse.transformPoint(this.snapPoint(p,d.targets,e.altKey))
      if (!Number.isFinite(q.x+q.y)) return
      const x=col===0?Math.min(q.x,b.r-1):b.x,y=row===0?Math.min(q.y,b.b-1):b.y
      const w=col===2?Math.max(1,q.x-b.x):b.r-x,h=row===1?d.minHeight:row===2?Math.max(1,q.y-b.y):b.b-y
      setTextFrame(d.el,{x,y,w,h})
      layoutText(this,d.el,d.value)
    }
    if (d.kind==='node-marquee') {
      d.area=pointsBox([d.p,p])
      const b=this.screenBox(d.area)
      d.nodePreview=d.anchors.filter(h=>d.add && h.selected ||
        h.x>=b.x && h.x<=b.r && h.y>=b.y && h.y<=b.b).map(h=>[h.i,h.j])
    }
    if (d.kind==='size') {
      const {col,row}=d.handle,b=d.box
      const anchor=pt(col===0?b.r:b.x,row===0?b.b:b.y)
      const q=this.snapPoint(p,d.targets,e.altKey)
      let sx=col===1||!b.w?1:(q.x-anchor.x)/((col===0?-1:1)*b.w)
      let sy=row===1||!b.h?1:(q.y-anchor.y)/((row===0?-1:1)*b.h)
      if (e.shiftKey || this.ratio && this.selected()[0]?.localName==='image') {
        if (col===1) sx=sy
        else if (row===1) sy=sx
        else sx=sy=Math.max(sx,sy)
      }
      if (Math.abs(sx)<.001) sx=.001
      if (Math.abs(sy)<.001) sy=.001
      this.transform(d.base,new DOMMatrix().translate(anchor.x,anchor.y).scale(sx,sy).translate(-anchor.x,-anchor.y))
    }
    if (d.kind==='rotate') {
      const {cx,cy}=d.box
      d.angle=(Math.atan2(p.y-cy,p.x-cx)-Math.atan2(d.p.y-cy,d.p.x-cx))*180/Math.PI
      if (e.shiftKey) d.angle=Math.round(d.angle/15)*15
      this.transform(d.base,new DOMMatrix().translate(cx,cy).rotate(d.angle).translate(-cx,-cy))
    }
    if (d.kind==='node') {
      const origin=this.world(d.handle)
      const q=this.snapPoint(pt(origin.x+p.x-d.p.x,origin.y+p.y-d.p.y),d.targets,e.altKey)
      const target=d.inverse.transformPoint(q)
      if (!Number.isFinite(target.x+target.y)) return this.notice('Cannot move nodes on a shape scaled to zero.')
      if (d.el.localName!=='path') {
        const path=asPath(d.el,pathData(d.el))
        d.el.replaceWith(path)
        d.el=path
      }
      changePoint(d.geometry,d.handle,target,e.altKey,this.nodeSelection)
      d.el.setAttribute('d',asData(d.geometry))
    }
    if (d.kind==='pen') {
      const node=this.pen.at(-1)
      const end=e.shiftKey?constrain(p,d.p,Math.PI/12):p
      node.forward=span(d.p,end)
      node.back=e.altKey?pt(0,0):span(end,d.p)
    }
    if (d.kind==='draw') this.drawPreview(d,p,e)
    if (d.before && !this.historyTab) this.updateDragThumbnails(d)
    this.renderOverlay()
    if (this.property==='transform' && d.before) this.renderInspector()
  },
  pointerUp(e) {
    const d=this.drag
    if (!d || d.pointer!==e.pointerId) return
    if (distance(this.local(e),d.start)>2 || d.changed) this.pointerMove(e)
    this.drag=null
    this.hints=[]
    this.view.style.cursor=cursors[this.tool]||'crosshair'
    if (d.kind==='builder') return finishBuilder(this,d)
    if (d.kind==='text-box') {
      const box=d.area && d.area.w*this.scale>=8?d.area:null
      return this.editText(box?null:d.el,{pos:d.p,box,click:pt(e.clientX,e.clientY)})
    }
    if (d.kind==='guide') {
      const pixel=this.local(e)
      if (!d.changed && d.old.length<=d.i || pixel.x<this.rulerSize() || pixel.y<this.rulerSize() ||
        pixel.x>this.view.clientWidth || pixel.y>this.view.clientHeight) this.guides.splice(d.i,1)
      this.renderGrid()
    }
    if (d.kind==='node' && !d.changed && d.clickSelection) this.nodeSelection=d.clickSelection
    if (d.kind==='node-marquee') {
      if (d.nodePreview) this.nodeSelection=d.nodePreview
      else if (!d.add) {
        // Keep thin and unpainted edges reachable for double-click insertion.
        if (d.target && d.target.id!==this.selection[0] && (e.ctrlKey || e.metaKey || !this.segmentAt(d.start)))
          this.select([d.target],false)
        else this.nodeIndex=null
      }
    }
    if (d.kind==='marquee') {
      if (this.tool==='builder' && d.add && this.builderScope)
        this.select(this.builderScope.map(id=>this.find(id)),false)
      if (d.area) {
        const b=d.area
        const parent=contents(this.find(this.inside)) || this.find(this.focusGroup) || this.art
        const hits=list(parent).filter(el=>{
          if (!this.canEdit([el])) return false
          const s=bounds(el,this.art)
          return b.x<=s.x && b.r>=s.r && b.y<=s.y && b.b>=s.b
        })
        this.select([...(d.add?this.selected():[]),...hits],false)
      } else if (this.tool==='builder') {
        if (d.target || !d.add) this.pick(d.target,d.add,false)
      } else if (this.focusGroup) this.escape()
    }
    if (d.before && d.changed) this.commit(({move:'Move',node:'Edit nodes',size:'Resize',reflow:'Resize text box',rotate:'Rotate'})[d.kind],d.before)
    else if (d.kind==='move' && !e.shiftKey && this.selection.length>1) this.select([d.target],false)
    if (d.kind==='draw' && d.preview) {
      if (d.tool==='pencil') d.preview.setAttribute('d',simplePath(d.points,this.smooth/this.scale))
      this.add(d.preview,'Draw '+tools[d.tool][1].toLowerCase())
    }
    this.refresh()
  },
  paintAttrs(open=false) {
    const s=this.style
    const sw=s['stroke-width']
    const stroke=s.stroke==='none' || Number(sw)===0
    return {fill:open?'none':s.fill,stroke:open && stroke?(s.fill==='none'?'#282338':s.fill):s.stroke,
      'stroke-width':open && stroke ? (sw>0?sw:2):sw,'stroke-linecap':'round','stroke-linejoin':'round',opacity:s.opacity}
  },
  drawPreview(d,p,e) {
    if (d.tool==='pencil') {
      if (distance(d.points.at(-1),p)*this.scale<=1) return
      d.points.push(p)
      d.trace+='L'+round(p.x)+','+round(p.y)
      d.preview ||= svg('path',this.paintAttrs(true))
      d.preview.setAttribute('d',d.trace)
      return
    }
    let q=this.snapPoint(p,d.targets,e.altKey)
    let a=d.p
    if (e.shiftKey) {
      if (d.tool==='line') q=constrain(q,a,Math.PI/4)
      else {
        const size=Math.max(Math.abs(q.x-a.x),Math.abs(q.y-a.y))
        q=pt(a.x+(q.x<a.x?-size:size),a.y+(q.y<a.y?-size:size))
      }
    }
    if (e.ctrlKey || e.metaKey) a=pt(2*a.x-q.x,2*a.y-q.y)
    const r=pointsBox([a,q])
    d.area=r
    const style=this.paintAttrs(d.tool==='line')
    if (d.tool==='line') d.preview=svg('line',{...style,x1:round(a.x),y1:round(a.y),x2:round(q.x),y2:round(q.y)})
    else if (r.w*this.scale>=1 && r.h*this.scale>=1) {
      if (d.tool==='rect') d.preview=svg('rect',{...style,x:round(r.x),y:round(r.y),width:round(r.w),height:round(r.h),rx:round(Math.min(d.radius,r.w/2,r.h/2))})
      else if (d.tool==='ellipse') d.preview=svg('ellipse',{...style,cx:round(r.cx),cy:round(r.cy),rx:round(r.w/2),ry:round(r.h/2)})
      else {
        const options=d.tool==='star'?{tips:d.tips,inner:d.inner}:{sides:d.sides}
        const geometry=radialAttrs({cx:r.cx,cy:r.cy,rx:r.w/2,ry:r.h/2,...options})
        d.preview=svg('polygon',{...style,...geometry,'aria-label':tools[d.tool][1]})
      }
    } else d.preview=null
  },
  penPath(ghost=false) {
    return penData(ghost && this.penCursor?[...this.pen,penNode(this.penCursor)]:this.pen,false)
  },
  finishPen(closed) {
    const pts=this.pen
    this.drag=null
    this.pen=this.penCursor=null
    this.penTargets=null
    this.hints=[]
    if (pts?.length>1) this.add(svg('path',{d:penData(pts,closed),...this.paintAttrs(!closed)}),'Draw curve')
    this.renderOverlay()
  },
  doubleClick(e) {
    if (!['select','node'].includes(this.tool)) return
    // Pointer capture redirects a double-click to the viewport. Re-hit the artwork.
    const target=this.root.elementFromPoint(e.clientX,e.clientY)
    const deep=this.hit(target,true)
    const el=this.selected()[0]
    if (!el) return
    if (this.tool==='node' && isShape(el)) {
      const pixel=this.local(e)
      if (e.shiftKey || this.handleAt(pixel)) return
      const hit=this.segmentAt(pixel)?.hit
      if (!hit) return
      // The same Bézier parameter splits the original without baking in its transform.
      const time=hit.curve.getTimeAt(hit.curve.length/2)
      this.edit('Insert node',()=>{
        const geo=editGeometry(el)
        const point=geo.children[hit.path.index].curves[hit.index].divideAtTime(time)?.segment1
        if (point) {
          el.replaceWith(asPath(el,asData(geo)))
          this.nodeIndex=[point.path.index,point.index]
        }
      })
    } else if (el.localName==='text') this.editText(el,{click:pt(e.clientX,e.clientY),selectAll:true})
    else if (el.localName==='g' && deep) {
      if (frameType(el)) {
        this.pick(deep)
      } else {
        this.focusGroup=el.id
        this.expanded.add(el.id)
        this.pick(this.hit(target))
      }
    } else if (isShape(el)) this.switchTool('node')
  },
  editNodes(label,apply) {
    const el=this.nodePath()
    if (!el || !this.nodeIndex) return this.notice('Select a node first.')
    this.edit(label,()=>{
      const geo=editGeometry(el)
      apply(geo,el)
      el.replaceWith(asPath(el,asData(geo)))
    })
  },
  nudgeNodes(dx,dy) {
    this.editNodes('Move nodes',(geo,el)=>{
      const delta=matrix(el,this.art).inverse().transformPoint({x:dx,y:dy,w:0})
      movePoints(geo,this.nodeSelection,delta)
    })
  },
  deleteNode() {
    this.editNodes(this.nodeSelection.length===1?'Delete node':'Delete nodes',geo=>{
      const byPath=new Map()
      for (const [i,j] of this.nodeSelection) {
        const path=geo.children[i]
        if (!byPath.has(path)) byPath.set(path,[])
        byPath.get(path).push(j)
      }
      for (const [path,indices] of byPath) {
        if (path.segments.length-indices.length<2) {
          if (geo.children.length<2) throw Error('A path needs at least two nodes.')
          path.remove()
        } else for (const j of indices.sort((a,b)=>b-a)) removePoint(path,j)
      }
      this.nodeIndex=null
    })
  },
  adjustNode(smooth) {
    const label=(smooth?'Smooth':'Corner')+(this.nodeSelection.length===1?' node':' nodes')
    this.editNodes(label,geo=>{
      for (const [i,j] of this.nodeSelection) {
        const segment=geo.children[i].segments[j]
        if (smooth) segment.smooth({type:'catmull-rom'})
        else segment.clearHandles()
      }
    })
  }
}
