import {matrix,refId,round} from './svg.js'

export const normalizeAngle=degrees=>round((degrees%360+360)%360,3)%360
export const preset=angle=>angle===0?'x':angle===90?'y':'custom'

// SVG maps the unit square to the object's local box before applying its
// transforms. Use the same basis for reading and writing page-space angles.
export function gradientSpace(target,art,userSpace=false) {
  const m=matrix(target,art)
  if (target && !userSpace) {
    const {width,height}=target.getBBox()
    m.scaleSelf(width || 1,height || 1)
  }
  return m
}

export function linearCoordinates(m,angle) {
  const radians=angle*Math.PI/180
  const cos=Math.cos(radians),sin=Math.sin(radians)
  // Project both box axes onto the dial direction. The extreme corners
  // must land at stops 0 and 1, even on a wide, skewed or rotated shape.
  const x=m.a*cos+m.b*sin,y=m.c*cos+m.d*sin
  const scale=(Math.abs(x)+Math.abs(y))/(x*x+y*y) || 0
  const dx=x*scale,dy=y*scale
  return {x1:round((1-dx)/2,10),y1:round((1-dy)/2,10),x2:round((1+dx)/2,10),y2:round((1+dy)/2,10)}
}

export function readDirection(chain,art,target) {
  if (chain[0].localName==='radialGradient') return {direction:'r'}
  const owner=k=>chain.find(g=>g.hasAttribute(k))
  const userSpace=owner('gradientUnits')?.getAttribute('gradientUnits')==='userSpaceOnUse'
  const transform=owner('gradientTransform')?.gradientTransform.baseVal
  const m=gradientSpace(target,art,userSpace)
  for (let i=0;i<transform?.numberOfItems;i++) m.multiplySelf(transform.getItem(i).matrix)
  const coordinate=k=>{
    const value=owner(k)?.getAttribute(k) ?? (k==='x2'?'100%':'0')
    if (!value.trim().endsWith('%')) return parseFloat(value) || 0
    const size=k[0]==='x'?art.viewBox.baseVal.width:art.viewBox.baseVal.height
    return parseFloat(value)/100*(userSpace?size:1)
  }
  const x=coordinate('x2')-coordinate('x1'),y=coordinate('y2')-coordinate('y1')
  // The direction of a color change is normal to the lines of equal color.
  // Normals transform by the inverse transpose, unlike points on the shape.
  const inv=m.inverse()
  const angle=normalizeAngle(Math.atan2(inv.c*x+inv.d*y,inv.a*x+inv.b*y)*180/Math.PI) || 0
  return {angle,direction:transform || userSpace || !x && !y?'original':preset(angle)}
}

// Different aspect ratios can share the same stops through a local href.
// Treat those fills as one paint when reopening a group.
export function gradientBase(art,fill) {
  const id=refId(fill)
  const g=id && art.getElementById(id)
  if (g?.localName==='linearGradient' && !g.childElementCount && g.hasAttribute('href')) {
    const template=art.getElementById(g.getAttribute('href').slice(1))
    if (template?.localName==='linearGradient') return template
  }
  return g
}
