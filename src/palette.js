import {drawable,hidden,inherited,isRaster,maxSVG,parseArt,refId} from './svg.js'
import {solidColor} from './colors.js'

// Keep the original pixels of small, indexed palettes. For photos, group
// similar shades first, then favor both coverage and distance from earlier
// picks. Every representative is a real pixel, not an averaged color.
function representatives(histogram) {
  const colors=[...histogram.keys()].sort((a,b)=>histogram.get(b)-histogram.get(a))
  if (colors.length<=64) return colors
  const bins=new Map()
  let total=0
  for (const rgb of colors) {
    const key=rgb & 0xf0f0f0
    if (!bins.has(key)) bins.set(key,{rgb,r:rgb>>16,g:rgb>>8&255,b:rgb&255,weight:0,distance:Infinity})
    bins.get(key).weight+=histogram.get(rgb)
    total+=histogram.get(rgb)
  }
  const candidates=[...bins.values()].filter(c=>c.weight>=total/4096)
  let best=candidates.reduce((a,b)=>a.weight>b.weight?a:b)
  const picks=[]
  while (best && picks.length<24) {
    const {rgb,r,g,b}=best
    picks.push(rgb)
    best=null
    let score=0
    for (const c of candidates) {
      c.distance=Math.min(c.distance,(r-c.r)**2+(g-c.g)**2+(b-c.b)**2)
      const value=c.distance*Math.sqrt(c.weight)
      if (c.distance>=24**2 && value>score) {best=c;score=value}
    }
  }
  return picks
}

async function imageColors(source) {
  let image
  try {
    if (typeof source==='string') {
      image=new Image()
      image.src=source
      await image.decode()
    } else image=await createImageBitmap(source)
    const {width,height}=image
    const scale=Math.min(1,1024/Math.max(width,height),Math.sqrt(65536/(width*height)))
    const canvas=document.createElement('canvas')
    canvas.width=Math.max(1,Math.round(width*scale))
    canvas.height=Math.max(1,Math.round(height*scale))
    const ctx=canvas.getContext('2d')
    ctx.imageSmoothingEnabled=false
    ctx.drawImage(image,0,0,canvas.width,canvas.height)
    const {data}=ctx.getImageData(0,0,canvas.width,canvas.height)
    const counts=new Map()
    for (let i=0;i<data.length;i+=4) {
      if (!data[i+3]) continue
      const rgb=data[i]<<16 | data[i+1]<<8 | data[i+2]
      counts.set(rgb,(counts.get(rgb)||0)+data[i+3])
    }
    return representatives(counts).map(c=>'#'+c.toString(16).padStart(6,'0'))
  } catch {
    throw Error('Could not read this image. Try a PNG, JPEG, GIF or WebP.')
  } finally {image?.close?.()}
}

// Walk drawable content, following only referenced paints. This preserves
// exact vector colors (even tiny details) without sampling the editor paper,
// antialiased edges, mask geometry or unused definitions.
export async function drawingColors(art) {
  const colors=new Set(),images=new Set(),definitions=new Set()
  function add(value,current) {
    const id=refId(value)
    if (id) return definition(id)
    const color=solidColor(value.toLowerCase()==='currentcolor'?current:value)
    if (color) colors.add(color)
  }
  function definition(id) {
    if (!id || definitions.has(id)) return
    definitions.add(id)
    const node=art.getElementById(id)
    if (!node) return
    if (node.matches('linearGradient,radialGradient')) {
      const stops=node.querySelectorAll(':scope > stop')
      if (!stops.length) definition(node.getAttribute('href')?.slice(1))
      for (const stop of stops) if (parseFloat(stop.getAttribute('stop-opacity'))!==0)
        add(stop.getAttribute('stop-color')||'black',inherited(stop,'color','black'))
    } else if (node.localName==='filter') {
      for (const fx of node.querySelectorAll('feFlood,feDropShadow')) if (parseFloat(fx.getAttribute('flood-opacity'))!==0)
        add(fx.getAttribute('flood-color')||'black',inherited(fx,'color','black'))
    } else if (node.matches('pattern,marker')) {
      definition(node.getAttribute('href')?.slice(1))
      visit(node,{})
    }
  }
  const visited=new Set()
  function visit(el,parent) {
    if (hidden(el) || parseFloat(el.getAttribute('opacity'))===0) return
    const tag=el.localName
    const style={...parent}
    for (const k of ['fill','stroke','color','fill-opacity','stroke-opacity','stroke-width']) {
      const value=el.getAttribute(k)
      if (value && value!=='inherit') style[k]=value
    }
    for (const k of ['filter','marker-start','marker-mid','marker-end']) definition(refId(el.getAttribute(k)))
    if (tag==='image') {
      const href=el.getAttribute('href')
      if (isRaster(href)) images.add(href)
    } else if (tag==='use') {
      const id=el.getAttribute('href')?.slice(1),target=id && art.getElementById(id)
      const key=id+JSON.stringify(style)
      if (target && !visited.has(key)) {
        visited.add(key)
        visit(target,style)
      }
    } else if (!el.matches('svg,g,symbol,pattern,marker') &&
        (!el.matches('text,tspan,textPath') || [...el.childNodes].some(n=>n.nodeType===3 && n.textContent.trim()))) {
      if (tag!=='line' && parseFloat(style['fill-opacity'])!==0) add(style.fill||'black',style.color||'black')
      if (style.stroke && parseFloat(style['stroke-opacity'])!==0 && parseFloat(style['stroke-width'])!==0)
        add(style.stroke,style.color||'black')
    }
    for (const child of el.children) if (drawable.includes(child.localName) || child.matches('tspan,textPath')) visit(child,style)
  }
  visit(art,{})
  for (const href of images) for (const color of await imageColors(href)) colors.add(color)
  return [...colors]
}

export async function fileColors(file) {
  if (/\.svg$/i.test(file.name) || file.type==='image/svg+xml') {
    if (file.size>maxSVG) throw Error('Use an SVG under 24 MB.')
    return drawingColors(parseArt(await file.text()))
  }
  if (file.size>16000000) throw Error('Use a picture under 16 MB.')
  return imageColors(file)
}
