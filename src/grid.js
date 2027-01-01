import {pt, rect, distance, clamp, round, corners, offset, list, pointsBox, contents, isShape, frameType,frameBase} from './svg.js'
import {baked,bounds,nearest} from './paths.js'

export const gridDefaults = {
  show:false, mode:'auto', type:'square', size:80, height:40, div:4, angle:30,
  major:'#8191c2', minor:'#95a0c5', majorAlpha:48, minorAlpha:23, originX:0,originY:0
}
export const snapDefaults = {
  on:true, grid:true, page:true, guides:true, edges:true, centers:true, points:true,
  gaps:true, curves:false, pixel:false, tolerance:6
}
const targets=['grid','page','guides','edges','centers','points','gaps','curves','pixel']
export const snapPresets={
  Drawing:targets.filter(key=>snapDefaults[key]),
  'Object layout':['page','guides','edges','centers','gaps'],
  'Nodes & curves':['guides','points','curves'],
  'Grid only':['grid'],
  'Pixels only':['pixel']
}
export const presetName=s=>Object.keys(snapPresets).find(k=>targets.every(t=>s[t]===snapPresets[k].includes(t))) || 'Custom'
export function applyPreset(s,name) {
  if (!Object.hasOwn(snapPresets,name)) return
  s.on=true
  for (const k of targets) s[k]=snapPresets[name].includes(k)
}
export function gridBasis(g, scale, page) {
  // Zoom by powers of two, so all old grid intersections stay on the grid.
  const auto=g.mode==='auto'
  const step=auto ? 16*2**Math.round(Math.log2(14/(scale*16))) : g.size/g.div
  const vertical=g.type==='rect' ? auto ? step/2 : g.height/g.div : step
  const iso=g.type==='iso'
  const angle=g.angle*Math.PI/180
  const a=iso ? pt(step*Math.cos(angle),step*Math.sin(angle)) : pt(step,0)
  const b=iso ? pt(-a.x,a.y) : pt(0,vertical)
  const det=a.x*b.y-b.x*a.y
  const x=page.x+g.originX,y=page.y+g.originY
  const at=(i,j)=>pt(x+i*a.x+j*b.x,y+i*a.y+j*b.y)
  const uv=p=>pt(((p.x-x)*b.y-(p.y-y)*b.x)/det,((p.y-y)*a.x-(p.x-x)*a.y)/det)
  return {step,vertical,iso,a,b,at,uv,div:g.div}
}
export function closestGrid(p,basis) {
  const {iso,at,uv}=basis
  const q=uv(p)
  if (!iso) return at(Math.round(q.x),Math.round(q.y))
  // Isometric intersections alternate between even and odd columns.
  const u=q.x-q.y, v=q.x+q.y
  const even=n=>2*Math.round(n/2), odd=n=>2*Math.round((n-1)/2)+1
  const candidates=[even,odd].map(fn=>at((fn(v)+fn(u))/2,(fn(v)-fn(u))/2))
  return distance(candidates[0],p)<distance(candidates[1],p)?candidates[0]:candidates[1]
}
function ticks(zoom) {
  const base=Math.pow(10,Math.floor(Math.log10(65/zoom)))
  return [1,2,5,10].map(v=>v*base).find(v=>v*zoom>=54)
}
function line(ctx, a, b) {
  ctx.moveTo(a.x,a.y)
  ctx.lineTo(b.x,b.y)
}
function crisp(n) { return Math.floor(n)+.5 }
const features=(b,axis)=> axis==='x'?[b.x,b.cx,b.r]:[b.y,b.cy,b.b]
export const gridMethods={
  screen(p) { return pt(this.pan.x+(p.x-this.page.x)*this.scale,this.pan.y+(p.y-this.page.y)*this.scale) },
  world(p) { return pt((p.x-this.pan.x)/this.scale+this.page.x,(p.y-this.pan.y)/this.scale+this.page.y) },
  local(event) {
    const r=this.view.getBoundingClientRect()
    return pt(event.clientX-r.left,event.clientY-r.top)
  },
  screenBox(b) {
    const p=this.screen(b)
    return rect(p.x,p.y,b.w*this.scale,b.h*this.scale)
  },
  fit(box=this.page) {
    const {clientWidth:w,clientHeight:h}=this.view
    const gutter=Math.min(48,Math.max(20,w*.052),Math.max(18,h*.071))
    const room=this.rulerSize()
    this.scale=clamp(Math.min((w-room-2*gutter)/Math.max(1,box.w),(h-room-2*gutter)/Math.max(1,box.h)),.001,64)
    this.pan=pt((w+room)/2-(box.cx-this.page.x)*this.scale,(h+room)/2-(box.cy-this.page.y)*this.scale)
    this.fitted=box===this.page
    this.renderView()
  },
  zoom(f,anchor=pt(this.view.clientWidth/2,this.view.clientHeight/2)) {
    const old=this.scale
    this.scale=clamp(this.scale*f,.001,64)
    const k=this.scale/old
    this.pan=pt(anchor.x+(this.pan.x-anchor.x)*k,anchor.y+(this.pan.y-anchor.y)*k)
    this.fitted=false
    this.renderView()
  },
  rulerSize() { return this.rulers ? 19 : 0 },
  renderView() {
    const {scale,pan,page}=this
    this.$('.paper').style.cssText=`left:${pan.x}px;top:${pan.y}px;width:${page.w*scale}px;height:${page.h*scale}px;`
    this.$('[data-zoom]').textContent=round(scale*100,scale<.1?2:0)+'%'
    this.positionText()
    this.updatePrompt()
    this.renderGrid()
    this.renderOverlay()
  },
  renderGrid() {
    const canvas=this.$('canvas.grid'), g=this.grid, s=this.scale
    const dpr=window.devicePixelRatio||1, w=this.view.clientWidth, h=this.view.clientHeight
    if (canvas.width!==Math.round(w*dpr) || canvas.height!==Math.round(h*dpr)) {
      canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr)
    }
    const c=canvas.getContext('2d')
    c.setTransform(dpr,0,0,dpr,0,0)
    c.clearRect(0,0,w,h)
    if (g.show) {
      c.save()
      c.beginPath()
      c.rect(this.pan.x,this.pan.y,this.page.w*s,this.page.h*s)
      c.clip()
      const {uv,at,iso,div}=gridBasis(g,s,this.page)
      const cornersUV=corners(rect(0,0,w,h)).map(p=>uv(this.world(p)))
      const span=pointsBox(cornersUV)
      const families=[
        [span.x,span.r,i=>[at(i,span.y-2),at(i,span.b+2)]],
        [span.y,span.b,j=>[at(span.x-2,j),at(span.r+2,j)]]
      ]
      if (iso) families.push([span.x-span.b,span.r-span.y,k=>[at(k+span.y-2,span.y-2),at(k+span.b+2,span.b+2)]])
      for (const major of [false,true]) {
        c.beginPath()
        c.strokeStyle=major?g.major:g.minor
        c.globalAlpha=(major?g.majorAlpha:g.minorAlpha)/100
        for (const [min,max,ends] of families) {
          let stride=major?div:1
          const limit=Math.max(w,h)/3
          if (!major && max-min>limit) continue
          while ((max-min)/stride>limit && limit>0) stride*=2
          if (limit===0) break
          for (let i=Math.ceil(min/stride)*stride;i<=max;i+=stride) {
            if (!major && i%div===0) continue
            let [a,b]=ends(i).map(p=>this.screen(p))
            if (!iso) {a=pt(crisp(a.x),crisp(a.y));b=pt(crisp(b.x),crisp(b.y))}
            line(c,a,b)
          }
        }
        c.stroke()
      }
      c.restore()
    }
    c.strokeStyle='#45ceff'
    c.beginPath()
    for (const {axis,value} of this.guides) {
      const z=crisp(this.screen(pt(value,value))[axis])
      if (axis==='x') line(c,pt(z,0),pt(z,h))
      else line(c,pt(0,z),pt(w,z))
    }
    c.stroke()
    const t=this.rulerSize()
    if (!t || !w || !h) return
    const step=ticks(s)
    c.fillStyle='#202126'
    c.fillRect(0,0,w,t)
    c.fillRect(0,0,t,h)
    c.strokeStyle='#62646e'
    c.fillStyle='#adafbb'
    c.font='10px "DM Sans",sans-serif'
    for (const axis of ['x','y']) {
      c.save()
      if (axis==='y') c.transform(0,1,-1,0,t,0)
      const inc=step/10
      const start=Math.ceil((t-this.pan[axis])/(inc*s))
      c.beginPath()
      for (let i=start;i*inc*s+this.pan[axis]<(axis==='x'?w:h);i++) {
        const pos=crisp(this.pan[axis]+i*inc*s)
        const major=i%10===0
        line(c,pt(pos,t),pt(pos,axis==='x'?t-(major?8:i%5===0?6:3):t))
        if (axis==='y') line(c,pt(pos,0),pt(pos,major?8:i%5===0?6:3))
        if (major) c.fillText(round(i*inc+this.page[axis],4),pos+3,axis==='x'?11:15)
      }
      c.stroke()
      c.restore()
    }
    c.fillStyle='#292a30'
    c.fillRect(0,0,t,t)
    c.strokeStyle='#777984'
    c.beginPath()
    line(c,pt(5,13.5),pt(14,13.5)); line(c,pt(5.5,4),pt(5.5,13));c.stroke()
  },
  snapTargets(skip=[]) {
    const opts=this.snap
    if (!opts.on || !(opts.edges || opts.centers || opts.gaps || opts.points || opts.curves)) return []
    const container=this.find(this.inside)
    const root=contents(container) || this.find(this.focusGroup) || this.art
    const targets=[]
    const candidates=list(root)
    if (frameType(container)) candidates.push(frameBase(container))
    for (const el of candidates) {
      if (skip.some(n=>n.contains(el) || el.contains(n)) || !this.visible(el)) continue
      const b=bounds(el,this.art)
      if (!Number.isFinite(b.x+b.y+b.w+b.h)) continue
      const target={box:b}
      targets.push(target)
      const shape=frameType(el)?frameBase(el):el
      if ((opts.points || opts.curves) && isShape(shape) && (shape.getAttribute('d')||shape.getAttribute('points')||'').length<8000) {
        try {
          const geometry=baked(shape,this.art)
          if (opts.points) target.points=geometry.children.flatMap(path=>path.segments.map(s=>pt(s.point.x,s.point.y)))
          if (opts.curves) target.geometry=geometry
        } catch {}
      }
    }
    return targets
  },
  snapPoint(p,targets,bypass=false) {
    const {dx,dy}=this.snapBox(rect(p.x,p.y,0,0),targets,bypass)
    return pt(p.x+dx,p.y+dy)
  },
  snapBox(b,targets=[],bypass=false) {
    this.hints=[]
    const opt=this.snap
    if (!opt.on || bypass) return {dx:0,dy:0}
    const tol=opt.tolerance/this.scale
    const axes=['x','y']
    const hits={}
    const propose=(axis,from,to,kind,info,priority=0)=>{
      const delta=to-from
      const diff=Math.abs(delta)
      if (diff>tol) return
      const score=diff-priority/this.scale
      if (!hits[axis] || score<hits[axis].score) hits[axis]={axis,delta,to,kind,info,score}
    }
    const moving=b.w!==0 || b.h!==0
    const probes=moving?[...corners(b),pt(b.cx,b.cy)]:[b]
    let pair
    const pairHit=(from,to,kind,priority)=>{
      const d=distance(from,to)
      const score=d-priority/this.scale
      if (d<=tol && (!pair || score<pair.score)) pair={from,to,kind,score}
    }
    if (opt.grid && this.grid.show) {
      const basis=gridBasis(this.grid,this.scale,this.page)
      for (const p of probes) {
        const near=closestGrid(p,basis)
        if (basis.iso) pairHit(p,near,'grid',0)
        else for (const axis of axes) propose(axis,p[axis],near[axis],'grid',near)
      }
    }
    if (opt.points || opt.curves) for (const target of targets) {
      const t=target.box
      for (const p of probes) {
        if (p.x<t.x-tol || p.x>t.r+tol || p.y<t.y-tol || p.y>t.b+tol) continue
        // Inside the node's hit area prefer the endpoint over a slightly
        // nearer point on its own curve, so joins really meet.
        if (opt.points && target.points) for (const q of target.points) pairHit(p,q,'node',Math.min(4,opt.tolerance*.75))
        if (opt.curves && target.geometry) {
          const hit=nearest(target.geometry,p)
          if (hit) pairHit(p,pt(hit.point.x,hit.point.y),'curve',.25)
        }
      }
    }
    for (const axis of axes) {
      const side=axis==='x'?'y':'x'
      const from=moving?features(b,axis):[b[axis]]
      const others=[]
      for (const t of [...targets,...(opt.page?[{box:this.page,page:true}]:[])]) {
        const values=features(t.box,axis)
        for (const n of from) {
          if (t.page || opt.edges) for (const to of [values[0],values[2]]) propose(axis,n,to,'edge',t.box,.6)
          if (t.page || opt.centers) propose(axis,n,values[1],'center',t.box,.8)
        }
        if (t.page || !opt.gaps || !moving) continue
        const cross=features(t.box,side)
        const crossB=features(b,side)
        if (cross[0]<crossB[2] && cross[2]>crossB[0]) others.push(values)
      }
      if (opt.guides) for (const g of this.guides) {
        if (g.axis===axis) for (const n of from) propose(axis,n,g.value,'guide',b,1)
      }
      if (others.length>1) {
        const left=others.filter(o=>o[2]<=from[0]+tol).sort((a,b)=>b[2]-a[2])
        const right=others.filter(o=>o[0]>=from[2]-tol).sort((a,b)=>a[0]-b[0])
        const length=from[2]-from[0]
        if (left.length && right.length) {
          const gap=(right[0][0]-left[0][2]-length)/2
          if (gap>0) propose(axis,from[0],left[0][2]+gap,'gap',[[left[0][2],left[0][2]+gap],[right[0][0]-gap,right[0][0]]],1.5)
        }
        if (left.length>1) {
          const start=left[1][2],end=left[0][0],next=left[0][2]
          if (end>start) propose(axis,from[0],next+end-start,'gap',[[start,end],[next,next+end-start]],1.5)
        }
        if (right.length>1) {
          const start=right[0][2],end=right[1][0],next=right[0][0]
          if (end>start) propose(axis,from[2],next-(end-start),'gap',[[start,end],[next-(end-start),next]],1.5)
        }
      }
    }
    // A curve or isometric intersection is an indivisible point. Mixing
    // its x and an unrelated candidate's y would land off the curve.
    if (pair && (!hits.x || !hits.y || pair.score<=Math.hypot(hits.x.delta,hits.y.delta))) {
      const dx=pair.to.x-pair.from.x,dy=pair.to.y-pair.from.y
      this.hints=[{kind:pair.kind,to:pair.to.x,axis:'x',info:pair.to,b:offset(b,dx,dy)}]
      return {dx,dy}
    }
    const dx=hits.x?.delta ?? (opt.pixel ? Math.round(b.x)-b.x : 0)
    const dy=hits.y?.delta ?? (opt.pixel ? Math.round(b.y)-b.y : 0)
    this.hints=Object.values(hits).map(hit=>({...hit,b:offset(b,dx,dy)}))
    return {dx,dy}
  }
}
