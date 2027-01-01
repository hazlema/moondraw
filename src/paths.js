// Paper is a calculator here. Its objects are transient and never own the scene.
import paper from 'paper/dist/paper-core.js'
import {textFrame} from './text-layout.js'
import {svg,attrs,matrix,isShape,inOrder,inherited,round,rect,pointsBox,corners,list,hidden,frameType,frameBase,refId} from './svg.js'

paper.setup([1,1])
paper.settings.insertItems = false
export const point = p => new paper.Point(p.x,p.y)
export const curve = () => new paper.Path({insert:false})
export const compound = data => new paper.CompoundPath(data)
export const asData = p => p.getPathData(null,5)
export function pathData(node) {
  const num = k => parseFloat(node.getAttribute(k)) || 0
  const x=num('x'), y=num('y'), w=num('width'), h=num('height')
  switch (node.localName) {
    case 'path': return node.getAttribute('d') || ''
    case 'line': return `M${num('x1')},${num('y1')}L${num('x2')},${num('y2')}`
    case 'polygon': case 'polyline': return 'M'+node.getAttribute('points')+(node.localName==='polygon'?'Z':'')
    case 'rect': {
      const rx = Math.min(w/2,num('rx')||num('ry')), ry=Math.min(h/2,num('ry')||num('rx'))
      return asData(new paper.Path.Rectangle(new paper.Rectangle(x,y,w,h),new paper.Size(rx,ry)))
    }
    case 'ellipse': case 'circle': {
      const rx = num('r')||num('rx'), ry=num('r')||num('ry')
      return asData(new paper.Path.Ellipse(new paper.Rectangle(num('cx')-rx,num('cy')-ry,2*rx,2*ry)))
    }
    default: throw Error('Choose shapes or curves for this operation.')
  }
}
export function baked(node, parent) {
  const p = compound(pathData(node))
  const m=matrix(node,parent)
  p.transform(new paper.Matrix(m.a,m.b,m.c,m.d,m.e,m.f))
  p.fillRule = inherited(node,'fill-rule','nonzero')
  if (!p.children.length) throw Error('The path has no points.')
  return p
}
// In document space, the bounds of a rotated curve can be much smaller
// than the rotated corners of its local box. Use the actual curve extrema.
export function bounds(el,root,painted=false) {
  const m=matrix(el,root), tilted=Math.abs(m.b)+Math.abs(m.c)>1e-8
  let b
  if (frameType(el)) b=bounds(frameBase(el),root,painted)
  else if (!painted && el.localName==='text') {
    const frame=textFrame(el)
    if (frame) b=pointsBox(corners(frame).map(p=>m.transformPoint(p)))
  }
  else if (el.localName==='g' && (tilted || painted)) {
    b=unionBox(list(el).filter(n=>!hidden(n)),root,painted)
  } else if (tilted && isShape(el)) {
    try {
      const box=baked(el,root).bounds
      b=rect(box.x,box.y,box.width,box.height)
    } catch { /* Empty paths have no curve extrema. */ }
  }
  if (!b) {
    const box=el.getBBox()
    b=pointsBox(corners(rect(box.x,box.y,box.width,box.height)).map(p=>m.transformPoint(p)))
  }
  if (!painted) return b
  // A crop must include ink, including horizontal/vertical open paths.
  const stroke=el.localName!=='g' && inherited(el,'stroke','none')!=='none'
  const half=stroke ? (parseFloat(inherited(el,'stroke-width',1)) || 0)/2 : 0
  const id=refId(el.getAttribute('filter'))
  const filter=id && root.getElementById(id)
  let spread=half,offsetX=0,offsetY=0
  // A later effect can extend ink from an earlier one beyond its own bounds.
  for (const part of filter?.querySelectorAll('feGaussianBlur,feDropShadow,feOffset') || []) {
    spread+=(parseFloat(part.getAttribute('stdDeviation')) || 0)*3
    const dx=parseFloat(part.getAttribute('dx')) || 0,dy=parseFloat(part.getAttribute('dy')) || 0
    offsetX+=Math.abs(dx*m.a+dy*m.c)
    offsetY+=Math.abs(dx*m.b+dy*m.d)
  }
  const extraX=spread*Math.hypot(m.a,m.c)+offsetX
  const extraY=spread*Math.hypot(m.b,m.d)+offsetY
  return rect(b.x-extraX,b.y-extraY,b.w+2*extraX,b.h+2*extraY)
}
export function unionBox(nodes,root,painted=false) {
  return nodes.length ? pointsBox(nodes.flatMap(el=>corners(bounds(el,root,painted)))) : null
}
export function asPath(node, d, keepTransform=true) {
  const el = svg('path',{d})
  for (const {name,value} of node.attributes) {
    if ((!keepTransform && name==='transform') || /^(?:d|x|y|x1|x2|y1|y2|cx|cy|r|rx|ry|width|height|points|data-md-radial)$/.test(name)) continue
    el.setAttribute(name,value)
  }
  return el
}
export function star(a,b,sides,inner,angle=-Math.PI/2) {
  const points=[]
  const count = inner===1 ? sides : sides*2
  for (let i=0; i<count; i++) {
    const r=i%2 ? inner : 1, theta=angle+Math.PI*2*i/count
    points.push([round(a.x+b.x*r*Math.cos(theta)),round(a.y+b.y*r*Math.sin(theta))].join(','))
  }
  return points.join(' ')
}
const split = p => p.children ? [...p.children] : [p]
const usable = p => p.segments?.length > 1 && p.length > .0001
function islands(item) {
  // Keep holes attached to their immediately enclosing contour.
  const rings = split(item).filter(usable).sort((a,b)=> Math.abs(b.area)-Math.abs(a.area))
  const parts=[]
  for (const ring of rings) {
    const owner = parts.findLast(p=>p.outside.contains(ring.firstSegment.point) && p.outside.clockwise!==ring.clockwise)
    if (owner) owner.data+=asData(ring)
    else parts.push({outside:ring, data:asData(ring)})
  }
  return parts.map(p=>p.data)
}
function divide(base, cutter) {
  if (cutter.children.every(p=>p.closed)) {
    return [...islands(base.subtract(cutter)), ...islands(base.intersect(cutter))]
  }
  // Close an open knife outside the target. This keeps the curved seam on
  // both halves instead of connecting its endpoints with a straight chord.
  const knife=cutter.children[0].clone({insert:false})
  if (cutter.children.length!==1 || !usable(knife)) throw Error('Select one open cutting path.')
  // An endpoint snapped exactly to the outline is a contact, not a crossing
  // in Paper. Add a tiny tangent continuation without changing the seam.
  const tip=knife.lastSegment.point
  const startPoint=knife.firstSegment.point
  const lead=Math.min(.01,knife.length*.0001)
  if (base.getNearestLocation(tip)?.distance<.0001)
    knife.add(tip.add(knife.getTangentAt(knife.length).multiply(lead)))
  if (base.getNearestLocation(startPoint)?.distance<.0001)
    knife.insert(0,startPoint.subtract(knife.getTangentAt(0).multiply(lead)))
  if (base.getCrossings(knife).length < 2)
    throw Error('Draw a cutting path that crosses the shape from edge to edge.')
  const box=base.bounds.unite(knife.bounds).expand(20)
  const outside=p=>!base.bounds.contains(p)
  const first=knife.firstSegment.point, last=knife.lastSegment.point
  // Project each tip along the direction in which it leaves the shape.
  const project=(p,v)=>{
    const toX=(v.x>0?box.right-p.x:box.left-p.x)/(v.x||1)
    const toY=(v.y>0?box.bottom-p.y:box.top-p.y)/(v.y||1)
    return p.add(v.multiply(Math.min(v.x?toX:Infinity,v.y?toY:Infinity)))
  }
  const tail=project(last,knife.getTangentAt(knife.length))
  const head=project(first,knife.getTangentAt(0).multiply(-1))
  const border=new paper.Path.Rectangle(box)
  const start=border.getNearestLocation(tail), end=border.getNearestLocation(head)
  if (!outside(first) || !outside(last)) {
    const crossings=base.getCrossings(knife)
    if (crossings.length!==2) throw Error('Extend the cutter beyond both edges.')
  }
  knife.add(tail)
  let i=start.index
  if (i!==end.index || start.offset>end.offset) {
    do { i=(i+1)%4; knife.add(border.segments[i].point) } while(i!==end.index)
  }
  knife.add(head)
  knife.closed=true
  return [...islands(base.subtract(knife)),...islands(base.intersect(knife))]
}
export const operations = {
  union:'Union', difference:'Difference', intersection:'Intersection', exclusion:'Exclusion',
  division:'Division', cutpath:'Cut path', combine:'Combine', breakapart:'Break apart', convert:'Object to path'
}
export function booleanResult(selection, op) {
  const els=inOrder(selection), base=els[0]
  if (!els.length || !els.every(isShape)) throw Error('Select curves or shapes. Enter a group to select its parts.')
  if (op==='convert') return els.map(el=>asPath(el,pathData(el)))
  if (!els.every(el=>el.parentNode===base.parentNode)) throw Error('Select shapes within the same group.')
  const single=op==='breakapart'
  if (single ? els.length!==1 : els.length<2) throw Error(single?'Select one compound path.':'Select at least two shapes.')
  if (['difference','cutpath','division'].includes(op) && els.length!==2) throw Error('Select two shapes. The upper shape is the cutter.')
  const shapes=els.map(el=>baked(el,base.parentNode))
  const [first,second]=shapes
  let parts
  switch (op) {
    case 'combine': parts=[shapes.map(asData).join('')]; break
    case 'breakapart': parts=first.children.map(asData); break
    case 'division': parts=divide(first,second); break
    case 'cutpath':
      if (!first.getIntersections(second).length) throw Error('The cutting path must cross the other path.')
      parts=split(first.divide(second,{trace:false,insert:false})).filter(usable).map(asData)
      break
    default: {
      const method=({union:'unite',difference:'subtract',intersection:'intersect',exclusion:'exclude'})[op]
      const result=shapes.reduce((a,b)=>a[method](b,{insert:false}))
      parts=[asData(result)]
    }
  }
  if (!parts.length || !parts.every(p=>p && !/NaN|Infinity/.test(p))) throw Error('The result would be empty. Try changing the overlap.')
  return parts.map((data,i)=>{
    const el=asPath(base,data,false)
    if (i) {
      el.removeAttribute('id')
      el.removeAttribute('data-mooncut-id')
      el.setAttribute('aria-label','Piece '+(i+1))
    }
    if (op==='cutpath') {
      if (inherited(base,'stroke','none')==='none') attrs(el,{stroke:inherited(base,'fill','#202332'),'stroke-width':1})
      el.setAttribute('fill','none')
    }
    return el
  })
}
export function editGeometry(el) {
  const geo=compound(pathData(el))
  if (!geo.children.length) throw Error('There are no nodes on this path.')
  return geo
}
export function nearest(geo,p) {
  return geo.getNearestLocation(point(p))
}
export function movePoints(geo,indices,delta) {
  if (!Number.isFinite(delta.x+delta.y)) throw Error('Cannot move nodes on a shape scaled to zero.')
  const shift=point(delta)
  for (const [i,j] of indices) {
    const segment=geo.children[i].segments[j]
    segment.point=segment.point.add(shift)
  }
}
export function changePoint(geo,{i,j,handle},p,independent,indices) {
  const segment=geo.children[i].segments[j]
  if (!handle) movePoints(geo,indices,point(p).subtract(segment.point))
  else {
    segment[handle]=point(p).subtract(segment.point)
    if (!independent) {
      const other=handle==='handleIn'?'handleOut':'handleIn'
      if (segment[other].length) segment[other]=segment[handle].normalize(-segment[other].length)
    }
  }
}
function restoreSplitHandles(node) {
  const a=node.previous, b=node.next
  if (!a || !b || (!a.handleOut.length && !b.handleIn.length)) return
  // At a cubic split, the nth derivatives on the two sides scale by t^n
  // and (1-t)^n. Use the strongest pair since the tangent vanishes at a cusp.
  const magnitudes=(end,outer,inner)=>{
    const p=end.point.subtract(node.point), q=p.add(outer)
    return [inner.length, q.subtract(inner.multiply(2)).length,
      p.subtract(q.subtract(inner).multiply(3)).length]
  }
  const left=magnitudes(a,a.handleOut,node.handleIn)
  const right=magnitudes(b,b.handleIn,node.handleOut)
  const strength=i=>Math.min(left[i],right[i])
  const k=[0,1,2].reduce((best,i)=>strength(i)>strength(best)?i:best)
  if (!strength(k)) return
  const t=1/(1+(right[k]/left[k])**(1/(k+1)))
  const out=a.handleOut.divide(t), into=b.handleIn.divide(1-t)
  const original=new paper.Curve(a.point,out,into,b.point)
  const split=original.divideAtTime(t)?.segment1
  // Ordinary or moved nodes must keep their neighbors' handles. Only merge
  // when re-splitting reproduces the join within SVG rounding precision.
  if (split && ['point','handleIn','handleOut'].every(k=>split[k].getDistance(node[k])<.0001)) {
    a.handleOut=out
    b.handleIn=into
  }
}
export function removePoint(path,index) {
  restoreSplitHandles(path.segments[index])
  path.removeSegment(index)
}
export function simplePath(points, tolerance) {
  const path = curve()
  for (const p of points) path.add(point(p))
  if (points.length>3) path.simplify(tolerance)
  return asData(path)
}
export function penData(nodes,closed) {
  const path=curve()
  for (const n of nodes) path.add(new paper.Segment(point(n),point(n.back),point(n.forward)))
  path.closed=closed
  return asData(path)
}
