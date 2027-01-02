import {esc, pt, matrix, matrixString, frameType, frameBase, isShape, round, nameOf, contents, clamp} from './svg.js'
import {editGeometry,bounds} from './paths.js'
import {liveEdge} from './layers.js'
import {textFrame} from './text-layout.js'

const line=(a,b,color,dash='')=>`<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="${color}" stroke-dasharray="${dash || 'none'}"/>`
const dot=(p,r,fill,stroke)=>`<circle cx="${p.x}" cy="${p.y}" r="${r}" fill="${fill}" stroke="${stroke}" stroke-width="1.3"/>`
const square=(p,r,fill,stroke)=>`<rect x="${p.x-r}" y="${p.y-r}" width="${2*r}" height="${2*r}" rx="1" fill="${fill}" stroke="${stroke}" stroke-width="1.4"/>`
const box=(b,stroke,fill='none',dash='none')=>`<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" fill="${fill}" stroke="${stroke}" stroke-dasharray="${dash}"/>`
const label=(x,y,message,bg='#534482')=>{
  const width=message.length*6.65+12
  return `<g transform="translate(${x} ${y})"><rect x="${-width/2}" y="-10" width="${width}" height="20" rx="4" fill="${bg}"/><text text-anchor="middle" y="3.8">${esc(message)}</text></g>`
}
const blue='#79acff', light='#ecf5ff'
const resizeHandles=[[0,0,'nwse'],[2,0,'nesw'],[0,2,'nesw'],[2,2,'nwse'],[0,1,'ew'],[2,1,'ew'],[1,0,'ns'],[1,2,'ns']]
export const overlayMethods={
  // Render a pending mark in the same coordinate system as its future
  // parent. The preview stays outside the document and its undo history.
  previewSVG(d) {
    const target=this.find(this.inside)
    const origin=this.screen(pt(0,0))
    let mark=d.preview.outerHTML
    if (target) {
      const parent=contents(target)
      const transform=matrix(parent || target.parentElement,this.art)
      let defs='', key, value
      if (parent) {
        key=parent.hasAttribute('mask')?'mask':'clip-path'
        value=parent.getAttribute(key)
      } else {
        d.edge ||= liveEdge(target,this.fresh())
        key=d.edge.localName==='mask'?'mask':'clip-path'
        value='url(#'+d.edge.id+')'
        defs='<defs>'+d.edge.outerHTML+'</defs>'
      }
      mark=defs+'<g transform="'+matrixString(transform)+'" '+key+'="'+esc(value)+'"><g transform="'+
        matrixString(transform.inverse())+'">'+mark+'</g></g>'
    }
    return '<g transform="translate('+origin.x+' '+origin.y+') scale('+this.scale+')">'+mark+'</g>'
  },
  hintSVG(hit) {
    const {axis,kind,to,info,b}=hit
    const x=axis==='x', pos=this.screen(pt(to,to))[axis], screen=this.screenBox(b)
    const color=x?'#53efb1':'#fd6889'
    if (kind==='gap') {
      const along=x?screen.cy:screen.cx
      const at=v=>x?pt(v,along):pt(along,v)
      return info.map(([a,b])=>{
        const p=at(this.screen(pt(a,a))[axis]), q=at(this.screen(pt(b,b))[axis])
        const cap=v=>line(pt(v.x-(x?0:4),v.y-(x?4:0)),pt(v.x+(x?0:4),v.y+(x?4:0)),color)
        return line(p,q,color)+cap(p)+cap(q)+label((p.x+q.x)/2+(x?0:20),(p.y+q.y)/2-(x?15:0),String(round(b-a,1)),x?'#116451':'#92334d')
      }).join('')
    }
    if (kind==='node') return square(this.screen(info),4,'#ffffff',color)
    if (kind==='curve') return dot(this.screen(info),4,'#105943',color)
    if (kind==='grid') {
      const p=this.screen(info)
      return line(pt(p.x-6,p.y),pt(p.x+6,p.y),color)+line(pt(p.x,p.y-6),pt(p.x,p.y+6),color)
    }
    const dest=this.screenBox(info)
    return x ? line(pt(pos,Math.min(screen.y,dest.y)-18),pt(pos,Math.max(screen.b,dest.b)+18),color)
      : line(pt(Math.min(screen.x,dest.x)-18,pos),pt(Math.max(screen.r,dest.r)+18,pos),color)
  },
  objectOutline(el,color=blue) {
    if (frameType(el)) el=frameBase(el)
    if (!isShape(el)) return box(this.screenBox(bounds(el,this.art)),color)
    const m=matrix(el,this.art)
    const start=this.screen(pt(m.e,m.f)), s=this.scale
    return `<path transform="matrix(${s*m.a} ${s*m.b} ${s*m.c} ${s*m.d} ${start.x} ${start.y})" d="${esc(el.localName==='path'?el.getAttribute('d'):this.shapePath(el))}" fill="none" stroke="${color}" stroke-width="1.4" vector-effect="non-scaling-stroke"/>`
  },
  builderSVG(nodes) {
    const work=this.builder,d=this.drag
    const painting=d?.kind==='builder'
    const remove=painting?d.remove:this.builderMode==='remove' || !!(work?.hot && work.alt)
    this.$('[data-cmd=builder-merge]')?.setAttribute('aria-pressed',!remove)
    this.$('[data-cmd=builder-remove]')?.setAttribute('aria-pressed',remove)
    if (!work?.map || work.art!==this.art) return nodes.map(el=>this.objectOutline(el)).join('')
    const origin=this.screen(pt(0,0))
    const edges=painting?work.map.areas.filter(r=>!d.painted.has(r)).map(r=>r.data).join(''):work.edges
    let str=`<g transform="translate(${origin.x} ${origin.y}) scale(${this.scale})">
      <path d="${edges}" stroke="#649bff" stroke-width="1.35" fill="none" vector-effect="non-scaling-stroke"/>`
    const data=painting?d.data:work.hot?.data
    if (data) {
      const color=remove?'#ff4259':'#387aff'
      str+=`<defs><pattern id="${work.pattern}" patternUnits="userSpaceOnUse" width="8" height="8" patternTransform="scale(${1/this.scale})">
        <rect width="8" height="8" fill="${color}" opacity="${painting ? .4 : .22}"/>
        <path d="M-1 1L1 -1M-1 9L9 -1M7 9L9 7" stroke="white" stroke-opacity=".65" stroke-width="1.5"/>
      </pattern></defs>
      <path class="builder-preview" d="${data}" fill="url(#${work.pattern})" stroke="${color}" stroke-width="2.4"
        stroke-linejoin="round" vector-effect="non-scaling-stroke"/>`
    }
    return str+'</g>'
  },
  textOutline(el,b) {
    const m=matrix(el,this.art)
    const point=(col,row)=>this.screen(m.transformPoint(pt([b.x,b.cx,b.r][col],[b.y,b.cy,b.b][row])))
    const points=[[0,0],[2,0],[2,2],[0,2]].map(([col,row])=>point(col,row))
    let str='<polygon fill="none" stroke="'+blue+'" points="'+points.map(p=>p.x+','+p.y).join(' ')+'"/>'
    if (this.drag && !['reflow','rotate'].includes(this.drag.kind)) return str
    const top=point(1,0),length=Math.hypot(m.c,m.d) || 1
    const rot=pt(top.x-24*m.c/length,top.y-24*m.d/length)
    this.handles.push({...rot,kind:'rotate',cursor:'grab'})
    str+=line(top,rot,blue)+dot(rot,4.3,'#fff','#466ed1')
    for (const [col,row,cursor] of resizeHandles) {
      const p=point(col,row)
      str+=square(p,3.5,light,'#497de1')
      this.handles.push({...p,col,row,kind:'reflow',cursor:cursor+'-resize'})
    }
    return str
  },
  nodeSVG(el) {
    const m=matrix(el,this.art)
    const at=p=>this.screen(m.transformPoint(pt(p.x,p.y)))
    const geo=this.drag?.geometry || editGeometry(el)
    const selectedNodes=new Set((this.drag?.nodePreview || this.nodeSelection).map(([i,j])=>i+':'+j))
    let str=this.objectOutline(el)
    const markers=[]
    geo.children.forEach((path,i)=>path.segments.forEach((seg,j)=>{
      const p=at(seg.point)
      const selected=selectedNodes.has(i+':'+j)
      if (selected || path.segments.length<=12) for (const handle of ['handleIn','handleOut']) {
        if (seg[handle].length===0) continue
        const h=at(seg.point.add(seg[handle]))
        str+=line(p,h,blue)+dot(h,3.4,light,'#4268bf')
        this.handles.push({...h,kind:'node',i,j,selected,handle,cursor:'crosshair'})
      }
      markers.push(square(p,selected?4.4:3.6,selected?'#2864e8':light,selected?'#fff':'#3964c8'))
      this.handles.push({...p,kind:'node',i,j,selected,cursor:'move'})
    }))
    return str+markers.join('')
  },
  renderOverlay() {
    this.handles=[]
    this.clippedBox=null
    let str=''
    const nodes=this.selected()
    const d=this.drag
    const mode=this.tool
    const frame=this.find(this.inside || this.focusGroup)
    const crumb=this.$('.context')
    crumb.hidden=!frame
    if (frame) {
      str+=box(this.screenBox(bounds(frame,this.art)),'#c2a9ff','none','5 4')
      crumb.textContent=(this.inside?'Inside ':'Editing ')+nameOf(frame)+'  ×'
    }
    if (!d && this.hover && !this.selection.includes(this.hover) && this.find(this.hover)) str+=this.objectOutline(this.find(this.hover),'#99c0ff91')
    const text=this.textTarget(),textBox=text && textFrame(text)
    if (this.typing || d?.kind==='text-box') {
      if (d?.area) {
        const b=this.screenBox(d.area)
        str+=box(b,blue,'#6599ff12','4 3')+label(b.cx,b.b+19,round(d.area.w,1)+' × '+round(d.area.h,1))
      }
    } else if (mode==='builder') str+=this.builderSVG(nodes)
    else if (textBox) str+=this.textOutline(text,textBox)
    else if (mode==='node' && nodes.length===1 && isShape(nodes[0])) {
      try {str+=this.nodeSVG(nodes[0])} catch {}
    } else if (nodes.length && ['select','node','text'].includes(mode) && !this.pen) {
      const b=this.screenBox(this.box(nodes))
      if (mode==='select' && nodes.length===1 && nodes[0].closest('[data-md-frame],[clip-path],[mask]') && this.canEdit(nodes))
        this.clippedBox=b
      if (nodes.length>1) for (const el of nodes) str+=this.objectOutline(el,'#84b9ff97')
      str+=box(b,blue)
      if (!d || ['size','rotate'].includes(d.kind)) {
        const rot=pt(b.cx,b.y-24)
        str+=line(pt(b.cx,b.y),rot,blue)+dot(rot,4.3,'#fff','#466ed1')
        this.handles.push({...rot,kind:'rotate',cursor:'grab'})
        const xs=[b.x,b.cx,b.r], ys=[b.y,b.cy,b.b]
        for (const [col,row,cursor] of resizeHandles) {
          if ((b.w<22 && col===1) || (b.h<22 && row===1)) continue
          const p=pt(xs[col],ys[row])
          str+=square(p,3.5,light,'#497de1')
          this.handles.push({...p,col,row,kind:'size',cursor:cursor+'-resize'})
        }
      }
      if (d?.kind==='size' || d?.kind==='rotate') {
        str+=label(b.cx,b.b+19,d.kind==='size'?round(b.w/this.scale,1)+' × '+round(b.h/this.scale,1):round(d.angle||0,1)+'°')
      }
    }
    if (d?.kind==='marquee' && d.area) str+=box(this.screenBox(d.area),blue,'#6599ff24')
    if (d?.nodePreview) {
      const b=this.screenBox(d.area),count=d.nodePreview.length
      str=box(b,blue,'#6599ff24','4 3')+str
      const x=clamp(b.cx,this.rulerSize()+44,this.view.clientWidth-44)
      const y=b.b+30<this.view.clientHeight?b.b+18:Math.max(this.rulerSize()+14,b.y-18)
      str+=label(x,y,count+(count===1?' node':' nodes'),'#2958ac')
    }
    if (d?.preview) {
      str+=this.previewSVG(d)
      if (d.area) {
        const b=this.screenBox(d.area)
        str+=box(b,blue,'none','3 3')+label(b.cx,b.b+19,round(d.area.w,1)+' × '+round(d.area.h,1))
      }
    }
    if (this.pen?.length) {
      const path=this.penPath(true)
      str+=`<path transform="translate(${this.screen(pt(0,0)).x} ${this.screen(pt(0,0)).y}) scale(${this.scale})" d="${path}" fill="none" stroke="${blue}" stroke-width="1.8" vector-effect="non-scaling-stroke"/>`
      for (const n of this.pen) {
        const p=this.screen(n)
        if (n.forward.x || n.forward.y) {
          const a=pt(p.x+n.forward.x*this.scale,p.y+n.forward.y*this.scale), b=pt(p.x+n.back.x*this.scale,p.y+n.back.y*this.scale)
          str+=line(a,b,blue)+dot(a,3,light,blue)+dot(b,3,light,blue)
        }
        str+=square(p,3.4,light,'#4472c9')
      }
    }
    for (const hint of this.hints) str+=this.hintSVG(hint)
    this.$('.overlay').innerHTML=str
  }
}
