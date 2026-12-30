import {attrs, matrix, numbers, pt, round} from './svg.js'
import {star} from './paths.js'

// Keep the original construction ellipse in local coordinates. The visible
// bounds of odd and even point counts differ, even at the same outer radius.
export function radialAttrs({cx,cy,rx,ry,tips,sides,inner}) {
  const ratio=tips?inner:100
  return {
    points:star(pt(cx,cy),pt(rx,ry),tips || sides,ratio/100),
    'data-md-radial':[cx,cy,rx,ry,ratio].join(' ')
  }
}

function radialShape(el) {
  const raw=el.getAttribute('points') || ''
  if (raw.length>8192) return
  const xy=numbers(raw), size=xy.length/2
  if (!Number.isInteger(size) || size<3 || size>64 || !xy.every(Number.isFinite)) return
  const saved=el.getAttribute('data-md-radial')
  const params=saved && saved.length<256 ? numbers(saved) : null
  if (saved && (params?.length!==5 || !params.every(Number.isFinite))) return
  // Earlier files and agent replies only carry the vertices. Match the entire
  // outline before offering controls so custom polygons stay untouched.
  for (const isStar of params?[params[4]!==100]:[false,true]) {
    const count=isStar?size/2:size
    if (!Number.isInteger(count) || count<3 || count>32) continue
    let [cx,cy,rx,ry,inner]=params || []
    if (!params) {
      cx=xy[0]
      cy=xy.filter((_,i)=>i%2).reduce((sum,y)=>sum+y,0)/size
      const i=Math.round(count/4), stride=isStar?4:2
      rx=(xy[i*stride]-xy[(count-i)*stride])/(2*Math.sin(2*Math.PI*i/count))
      ry=cy-xy[1]
      if (isStar) {
        // The ratio of RMS distances is unchanged by stretching the star.
        const sums=[0,0]
        for (let j=0;j<size;j++) sums[j%2]+=(xy[2*j]-cx)**2+(xy[2*j+1]-cy)**2
        inner=Math.round(100*Math.sqrt(sums[1]/sums[0]))
      }
    }
    if (!(rx>0 && ry>0) || isStar && !(Number.isInteger(inner) && inner>=1 && inner<=99)) continue
    const shape={el,cx,cy,rx,ry,...(isStar?{type:'star',tips:count,inner}:{type:'polygon',sides:count})}
    const expected=numbers(radialAttrs(shape).points)
    if (xy.every((v,i)=>Math.abs(v-expected[i])<.0002)) return shape
  }
}

export function readShape(el,root) {
  const type=el.localName
  if (type==='polygon') return radialShape(el)
  if (!['rect','ellipse','circle','line'].includes(type)) return
  const m=matrix(el,root)
  const sx=Math.hypot(m.a,m.b),sy=Math.hypot(m.c,m.d)
  if (!sx || !sy || !Number.isFinite(sx+sy)) return
  const value=k=>el[k].baseVal.value
  const shape={type,el,sx,sy}
  if (type==='rect') {
    const radius=el.hasAttribute('rx')?value('rx')*sx:value('ry')*sy
    return {...shape,radius:Math.min(radius,value('width')*sx/2,value('height')*sy/2)}
  }
  if (type==='circle') return {...shape,r:value('r')*sx}
  if (type==='ellipse') return {...shape,rx:value('rx')*sx,ry:value('ry')*sy}
  const start=m.transformPoint(pt(value('x1'),value('y1')))
  const end=m.transformPoint(pt(value('x2'),value('y2')))
  const dx=end.x-start.x,dy=end.y-start.y
  return {...shape,m,start,length:Math.hypot(dx,dy),'line-angle':Math.atan2(dy,dx)*180/Math.PI}
}

export function reshape(shape,key,value) {
  const {el,type,sx,sy}=shape
  if (type==='star' || type==='polygon') {
    attrs(el,radialAttrs({...shape,[key]:value}))
  } else if (type==='rect') {
    const r=Math.min(value,el.width.baseVal.value*sx/2,el.height.baseVal.value*sy/2)
    attrs(el,{rx:round(r/sx,6),ry:sx===sy?null:round(r/sy,6)})
  } else if (type==='circle' || type==='ellipse') {
    el.setAttribute(key,round(value/(key==='ry'?sy:sx),6))
  } else if (type==='line') {
    const {m,start,length,'line-angle':degrees}={...shape,[key]:value}
    const angle=degrees*Math.PI/180
    const end=m.inverse().transformPoint(pt(start.x+length*Math.cos(angle),start.y+length*Math.sin(angle)))
    if (!Number.isFinite(end.x+end.y)) throw Error('This line cannot be resized.')
    attrs(el,{x2:round(end.x,6),y2:round(end.y,6)})
  }
}
