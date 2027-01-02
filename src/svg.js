// Native SVG is the artwork. None of the editor chrome lives in this tree.
export const NS = 'http://www.w3.org/2000/svg'
export const primitives = ['path','rect','ellipse','circle','polygon','polyline','line']
export const drawable = [...primitives, 'text', 'image', 'g', 'use']
export const xml = element => new XMLSerializer().serializeToString(element)
export const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'})[ch])
export const clamp = (v, min, max) => Math.min(max, Math.max(min, v))
export const round = (n, precision = 4) => +Number(n).toFixed(precision)
export const numbers = s => (s || '').trim().split(/[\s,]+/).map(Number)
export const refId = value => value?.match(/^url\(\s*['"]?#([\w.:-]+)/)?.[1]
export const list = (parent) => [...parent.children].filter(el => drawable.includes(el.localName))
export const nameOf = el => el.getAttribute('aria-label') || el.querySelector(':scope > title')?.textContent ||
  ({g:'Group', rect:'Rectangle', ellipse:'Ellipse', circle:'Circle', path:'Curve', image:'Image', text: el.textContent.slice(0,30), use:'Instance'})[el.localName] || el.localName
export const isShape = el => primitives.includes(el?.localName)
export const hidden = el => el.getAttribute('display') === 'none' || el.getAttribute('visibility') === 'hidden'
export const frameType = el => el?.getAttribute('data-md-frame')
export const frameBase = el => frameType(el) === 'mask'
  ? el.querySelector(':scope > defs > mask > [id]') : list(el)[0]
export const contents = el => el?.querySelector(':scope > g[data-md-contents]')
export const insideFrame = el => el?.closest('[data-md-frame]')
export function attrs(node, values) {
  for (const [key,value] of Object.entries(values)) {
    if (value == null) node.removeAttribute(key)
    else node.setAttribute(key, value)
  }
  return node
}
export function svg(tag, values = {}, ...children) {
  const el = attrs(document.createElementNS(NS, tag), values)
  el.append(...children)
  return el
}
export function localMatrix(node) {
  const m = new DOMMatrix()
  const items = node?.transform?.baseVal
  for (let i=0; i < (items?.numberOfItems || 0); i++) m.multiplySelf(items.getItem(i).matrix)
  return m
}
export function matrix(node, root) {
  const m = new DOMMatrix()
  while (node && node !== root) {
    m.preMultiplySelf(localMatrix(node))
    node = node.parentElement
  }
  return m
}
export const matrixString = m => 'matrix(' + [m.a,m.b,m.c,m.d,m.e,m.f].map(v => round(v,8)).join(' ') + ')'
export function setMatrix(node, m) {
  if (!Number.isFinite(m.a+m.b+m.c+m.d+m.e+m.f)) throw Error('This transform is undefined.')
  if (m.isIdentity) node.removeAttribute('transform')
  else node.setAttribute('transform', matrixString(m))
}
export function moveTo(el, parent, root, before = null) {
  // Changing groups should preserve appearance as well as position. Make
  // inherited paint explicit only when the destination would change it.
  if (parent!==el.parentNode) {
    // SVGTransformList reads the original transforms at reduced precision.
    // Leave them intact when the two parents share a coordinate system.
    const from=matrix(el.parentElement,root), to=matrix(parent,root)
    if (['a','b','c','d','e','f'].some(k=>from[k]!==to[k]))
      setMatrix(el,to.inverse().multiply(from).multiply(localMatrix(el)))
    const defaults={fill:'#000000',stroke:'none','stroke-width':'1','fill-rule':'nonzero',
      'stroke-linejoin':'miter','stroke-linecap':'butt','fill-opacity':'1','stroke-opacity':'1',
      'font-size':'16','font-family':'serif','font-weight':'normal','color':'#000000'}
    for (const [key,fallback] of Object.entries(defaults)) {
      if (el.hasAttribute(key)) continue
      const value=inherited(el,key,fallback)
      if (inherited(parent,key,fallback)!==value) el.setAttribute(key,value)
    }
  }
  parent.insertBefore(el,before)
}
export const pt = (x,y) => ({x,y})
export const distance = (a,b) => Math.hypot(b.x-a.x,b.y-a.y)
export function rect(x, y, w, h) {
  return {x, y, w, h, r:x+w, b:y+h, cx:x+w/2, cy:y+h/2}
}
export function pointsBox(points) {
  const xs = points.map(p=>p.x), ys = points.map(p=>p.y)
  const x = Math.min(...xs), y = Math.min(...ys)
  return rect(x,y,Math.max(...xs)-x,Math.max(...ys)-y)
}
export const corners = b => [pt(b.x,b.y),pt(b.r,b.y),pt(b.r,b.b),pt(b.x,b.b)]
export const offset = (b,dx,dy) => rect(b.x+dx,b.y+dy,b.w,b.h)
export function artBox(root) {
  return rect(...numbers(root.getAttribute('viewBox')))
}
export function newArt(width, height) {
  return svg('svg',{width, height, viewBox:`0 0 ${width} ${height}`})
}
export function defs(root) {
  let d = root.querySelector(':scope > defs')
  if (!d) root.prepend(d=svg('defs'))
  return d
}
// SVG also allows definitions beside the artwork. Bring them along with the
// ones in <defs> before their parent is discarded.
const definitions=new Set(['linearGradient','radialGradient','pattern','clipPath','mask','filter','marker','symbol'])
export function adoptDefs(root,parent) {
  for (const el of [...parent.children]) {
    if (el.localName==='defs') defs(root).append(...el.children)
    else if (definitions.has(el.localName)) defs(root).append(el)
  }
}
export function safeName(s) {
  return String(s || '').replace(/[\\/:*?"<>|\u0000-\u001f]/g,'').trim().replace(/\.svg$/i,'').slice(0,100) || 'Untitled'
}

// Build a fresh tree of static primitives. Imported markup is never evaluated.
// URL-bearing attributes are restricted to fragment IDs and raster data URLs.
const tags = new Set([...drawable, 'svg','defs','title','desc','tspan','textPath','symbol','clipPath','mask','pattern',
  'linearGradient','radialGradient','stop','marker','filter','feGaussianBlur','feOffset','feFlood','feComposite',
  'feMerge','feMergeNode','feBlend','feColorMatrix','feDropShadow','feTurbulence','feDisplacementMap',
  'feComponentTransfer','feFuncR','feFuncG','feFuncB','feFuncA','feMorphology'])
const props = new Set(('fill fill-opacity fill-rule stroke stroke-width stroke-opacity stroke-linecap stroke-linejoin '+
  'stroke-dasharray stroke-dashoffset stroke-miterlimit paint-order opacity vector-effect color stop-color stop-opacity '+
  'flood-color flood-opacity font-size font-family font-weight font-style letter-spacing word-spacing text-anchor '+
  'text-decoration dominant-baseline alignment-baseline mask-type clip-rule visibility display color-interpolation-filters '+
  'filter clip-path mask marker-start marker-mid marker-end shape-rendering').split(' '))
const allowed = new Set(('id viewBox preserveAspectRatio aria-label xmlns x y x1 x2 y1 y2 width height r rx ry cx cy d points '+
  'transform dx dy fx fy fr offset gradientTransform gradientUnits spreadMethod clipPathUnits maskUnits maskContentUnits '+
  'patternTransform patternUnits patternContentUnits startOffset pathLength textLength lengthAdjust rotate orient refX refY '+
  'markerWidth markerHeight markerUnits filterUnits primitiveUnits in in2 result stdDeviation mode type values operator '+
  'k1 k2 k3 k4 slope intercept amplitude exponent tableValues seed baseFrequency numOctaves stitchTiles scale radius '+
  'xChannelSelector yChannelSelector').split(' '))
const idPattern = /^[a-zA-Z0-9_.:-]+$/
const controls = new Set(['data-cmd','data-layer','data-tip','data-field','data-setting','data-time','data-proof','data-zoom','data-drop'])
const linkTags = new Set(['use','textPath','linearGradient','radialGradient','pattern','image'])
export const maxSVG=24*1024*1024
export const isRaster = url => /^data:image\/(?:png|jpe?g|webp|gif);base64,[a-zA-Z0-9+/=]+$/i.test(url)
export function parseArt(source, {agent=false} = {}) {
  if (typeof source!=='string' || !source || source.length > (agent ? 800000 : maxSVG)) throw Error('The drawing is empty or too large.')
  if (/<!DOCTYPE[^>]*\[|<!ENTITY|<\?xml-stylesheet/i.test(source)) throw Error('Use a self-contained SVG.')
  const doc = new DOMParser().parseFromString(source, 'image/svg+xml')
  const root = doc.documentElement
  if (root.localName !== 'svg' || doc.querySelector('parsererror')) throw Error('The drawing is not valid SVG.')
  const seen = new Set()
  let count = 0
  function copy(node,depth) {
    if (++count > 12000 || depth > 80) throw Error('The drawing has too many objects or nested groups.')
    const tag = node.localName
    if (['metadata','namedview'].includes(tag)) return
    if (!tags.has(tag) || agent && tag==='image' || depth && tag==='svg' || node.namespaceURI && node.namespaceURI!==NS)
      throw Error(`The element <${tag}> is unsupported. Use a plain, static SVG.`)
    const el = svg(tag)
    function accept(k,v) {
      if (/^on/i.test(k)) throw Error('An SVG cannot contain scripts or event handlers.')
      if (k==='href') {
        if (!linkTags.has(tag)) return
        if (tag==='image' ? agent || !isRaster(v) : !v.startsWith('#') || !idPattern.test(v.slice(1)))
          throw Error('Use local references or embedded PNG, JPEG, GIF or WebP images.')
      } else if (k==='id') {
        if (!idPattern.test(v) || seen.has(v)) throw Error('Give the SVG objects unique IDs without spaces.')
        seen.add(v)
      } else if (k.startsWith('data-')) {
        if (controls.has(k)) return
        if (agent && /^(?:data-md-|data-mooncut-|data-pivot|data-joint|data-limits)/.test(k)) return
      } else if (props.has(k)) {
        const local=/^url\(\s*['"]?#[a-zA-Z0-9_.:-]+['"]?\s*\)$/.test(v)
        // CSS can also load a file named by a plain string, as in
        // image-set('…') or src('…'). Only font names need quotes.
        if (/\\|\/\*|@|var\s*\(|[;{}]/i.test(v) ||
          !local && (/url\s*\(/i.test(v) || k!=='font-family' && /\(.*['"]/s.test(v)))
          throw Error('Only self-contained SVG paint and effect references are supported.')
      } else if (!allowed.has(k) || k==='xmlns') return
      el.setAttribute(k,v)
    }
    for (const a of node.attributes) {
      if (a.name==='xml:space' && ['preserve','default'].includes(a.value))
        el.setAttributeNS('http://www.w3.org/XML/1998/namespace','xml:space',a.value)
      else if (a.name === 'inkscape:label') { if (!node.hasAttribute('aria-label')) accept('aria-label',a.value) }
      else if (a.name!=='style' && (!a.namespaceURI || a.name==='xlink:href')) accept(a.localName,a.value)
    }
    if (node.hasAttribute('style')) {
      for (const kv of node.getAttribute('style').split(';')) {
        const i = kv.indexOf(':'), key = kv.slice(0,i).trim()
        if (i>0 && props.has(key)) accept(key,kv.slice(i+1).trim())
      }
    }
    for (const c of node.childNodes) {
      if (c.nodeType===1) {
        const child = copy(c, depth+1)
        if (child) el.append(child)
      } else if ((c.nodeType===3 || c.nodeType===4) && ['title','desc','text','tspan','textPath'].includes(tag)) el.append(c.textContent)
    }
    return el
  }
  const result = copy(root,0)
  const vb = result.hasAttribute('viewBox') ? numbers(result.getAttribute('viewBox')) :
    [0,0,parseFloat(result.getAttribute('width')),parseFloat(result.getAttribute('height'))]
  if (vb.length!==4 || !vb.every(Number.isFinite) || vb[2]<=0 || vb[3]<=0 || Math.max(...vb.map(Math.abs))>1e7)
    throw Error('Use an SVG with a valid viewBox or width and height.')
  result.setAttribute('viewBox',vb.join(' '))
  for (const [i,key] of ['width','height'].entries()) if (!result.hasAttribute(key)) result.setAttribute(key,vb[i+2])
  for (const frame of result.querySelectorAll('[data-md-frame]')) {
    const base=frameBase(frame),items=contents(frame)
    if (frame.localName!=='g' || !['mask','clip'].includes(frameType(frame)) || !base || !items ||
      !drawable.includes(base.localName) || base===items || !(items.hasAttribute('clip-path') || items.hasAttribute('mask')))
      throw Error('This mask is incomplete.')
  }
  return result
}

export function references(node) {
  const ids = new Set()
  for (const el of [node, ...node.querySelectorAll('*')]) {
    for (const attr of el.attributes) {
      if (attr.localName==='href' && attr.value[0]==='#') ids.add(attr.value.slice(1))
      else if (props.has(attr.localName) && attr.value.startsWith('url(')) {
        const id = attr.value.match(/#([\w.:-]+)/)?.[1]
        if (id) ids.add(id)
      }
    }
  }
  return ids
}
// Resolve transitive paint servers and clip references. Unselected siblings
// and unused definitions must not travel with a selection sent to an agent.
export function collectRefs(fragment, source) {
  const pending = [...references(fragment)], seen = new Set()
  while (pending.length) {
    const id = pending.pop()
    if (seen.has(id) || fragment.getElementById(id)) continue
    seen.add(id)
    const ref = source.getElementById(id)
    if (ref) {
      defs(fragment).append(ref.cloneNode(true))
      pending.push(...references(ref))
    }
  }
}
export function remap(root, generate) {
  const map = new Map()
  const els = [root, ...root.querySelectorAll('*')]
  for (const el of els) if (el.id) {
    const fresh = generate(el.id,el)
    map.set(el.id, fresh)
    el.id = fresh
  }
  for (const el of els) for (const attr of el.attributes) {
    if (attr.localName==='href' && attr.value.startsWith('#') && map.has(attr.value.slice(1))) attr.value = '#'+map.get(attr.value.slice(1))
    else if (props.has(attr.localName) && attr.value.startsWith('url(')) attr.value = attr.value.replace(/#([\w.:-]+)/g,(_,id)=>'#'+(map.get(id)||id))
  }
}
export function ensureIds(root, generate) {
  for (const el of [root,...root.querySelectorAll(drawable.join(','))]) {
    if (drawable.includes(el.localName) && !el.id) el.id=generate()
  }
}
export function inOrder(els) {
  return [...els].sort((a,b)=>a===b ? 0 : a.compareDocumentPosition(b) & 4 ? -1 : 1)
}
export function inherited(el, prop, fallback) {
  let p=el
  while (p && p instanceof SVGElement) {
    if (p.hasAttribute(prop)) return p.getAttribute(prop)
    p=p.parentElement
  }
  return fallback
}
