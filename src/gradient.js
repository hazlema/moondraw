import {clamp,defs,inherited,references,refId,round,svg} from './svg.js'
import {button,icon,spinner} from './shell.js'
import {byte,hex,colorParts} from './colors.js'
import {gradientBase,gradientSpace,linearCoordinates,normalizeAngle,preset,readDirection} from './gradient-geometry.js'

const isGradient=el=>['linearGradient','radialGradient'].includes(el?.localName)
const unit=n=>clamp(n,0,1)
const percent=n=>round(n*100,3)

function fraction(value,fallback=0) {
  const n=parseFloat(value)
  return Number.isFinite(n)?n/(value.trim().endsWith('%')?100:1):fallback
}

export function readGradient(source,art,target) {
  if (!isGradient(source)) return
  // A template can supply the stops while the referencing gradient sets the
  // angle or focal point. Follow local links only and tolerate cycles.
  const seen=new Set()
  let g=source
  while (isGradient(g) && !seen.has(g)) {
    seen.add(g)
    const link=g.getAttribute('href')
    if (!link) break
    g=art.getElementById(link.slice(1))
  }
  const chain=[...seen]
  const stops=chain.find(g=>g.querySelector(':scope > stop'))?.querySelectorAll(':scope > stop') || []
  const nodes=[]
  for (const stop of stops) {
    const style=getComputedStyle(stop)
    const node=colorParts(style.stopColor)
    node.opacity=round(node.opacity*unit(fraction(style.stopOpacity,1)),6)
    // SVG clamps each stop to the previous offset. Equal offsets are valid.
    node.offset=Math.max(nodes.at(-1)?.offset || 0,unit(fraction(stop.getAttribute('offset'))))
    nodes.push(node)
  }
  return {source,nodes,...readDirection(chain,art,target)}
}

export function gradientCSS({nodes,direction,angle}) {
  const stops=nodes.map(n=>n.color+byte(n.opacity*255)+' '+percent(n.offset)+'%')
  const mode=direction==='r'?'radial-gradient(closest-side':'linear-gradient('+(angle+90)+'deg'
  return stops.length>1?mode+','+stops.join(',')+'), var(--checks)':nodes[0]?.color
}

// Inserting a node shouldn't change the artwork until its color or opacity
// is edited. Interpolate the channels and alpha separately, as SVG does.
function midpoint(nodes) {
  const a=nodes.findLast(n=>n.offset<=.5) || nodes[0]
  const b=nodes.find(n=>n.offset>.5) || a
  const t=a===b?0:(.5-a.offset)/(b.offset-a.offset)
  const mix=(x,y)=>x+t*(y-x)
  const channel=(n,i)=>parseInt(n.color.slice(i,i+2),16)
  const color=hex([1,3,5].map(i=>mix(channel(a,i),channel(b,i))))
  return {offset:.5,color,opacity:round(mix(a.opacity,b.opacity),6)}
}

function svgStops(nodes) {
  return nodes.map(({offset,color,opacity})=>svg('stop',{offset,'stop-color':color,'stop-opacity':opacity}))
}

// Measure once, before previewing anything. Dragging the compass then only
// updates the paint servers, without measuring the artwork on every move.
function gradientDraft(editor,targets,value,original,nodes) {
  const base=gradientBase(editor.art,value)
  const parts=targets.map(el=>{
    const fill=inherited(el,'fill',null)
    const source=original && gradientBase(editor.art,fill)===base?editor.find(refId(fill)):null
    return {el,source,space:gradientSpace(el,editor.art),selector:'.paper > svg #'+CSS.escape(el.id)}
  })
  const ids=[]
  const same=(direction,angle)=>original?.direction===direction && (direction==='r' || original.angle===angle)
  function paints(direction,angle) {
    const keep=same(direction,angle)
    const fallback=direction==='r' || direction==='original'?original?.source:null
    const groups=new Map()
    for (const part of parts) {
      // Preserve existing coordinates on stop edits. New targets in a mixed
      // selection need their own axis, even when the dial hasn't moved.
      const source=keep?part.source || fallback:null
      const coords=source || direction==='r'?null:linearCoordinates(part.space,angle)
      const key=source || (coords?[coords.x2,coords.y2].join(','):'radial')
      if (!groups.has(key)) {
        const g=source?source.cloneNode(false):coords?svg('linearGradient',coords):svg('radialGradient')
        g.id=ids[groups.size] ??= editor.fresh()
        groups.set(key,{g,source,parts:[]})
      }
      groups.get(key).parts.push(part)
    }
    const result=[...groups.values()],primary=groups.get(base) || result[0]
    for (const {g,source} of result) {
      // Point new axes at the common stops. Retarget an existing link only
      // if its template is part of this edit too.
      const template=source?groups.get(editor.find(source.getAttribute('href')?.slice(1))):primary
      if (template && template.g!==g) g.setAttribute('href','#'+template.g.id)
      else g.append(...svgStops(nodes))
    }
    return result
  }
  return {paints,unchanged:(direction,angle)=>same(direction,angle) && parts.every(part=>part.source)}
}

function applyGradient(editor,targets,paints) {
  editor.editPaint('Apply gradient',()=>{
    editor.requireEdit(targets)
    const previous=new Set()
    for (const {g,parts} of paints) {
      for (const {el,source} of parts) {
        el.setAttribute('fill','url(#'+g.id+')')
        if (source && source.parentElement.localName==='defs' && !source.querySelector('[id]')) previous.add(source)
      }
    }
    // A locked sibling, stroke or linked gradient can still need the old
    // paint. Retire unused links before checking their shared template.
    const used=previous.size?references(editor.art):new Set()
    if (paints.length===1 && previous.size===1) {
      const [old]=previous
      if (!used.has(old.id)) {
        const [{g}]=paints
        g.id=old.id
        old.replaceWith(g)
        for (const el of targets) el.setAttribute('fill','url(#'+g.id+')')
        return
      }
    }
    defs(editor.art).append(...paints.map(p=>p.g))
    for (const old of previous) if (!used.has(old.id)) old.remove()
    if (previous.size>1) {
      const remaining=references(editor.art)
      for (const old of previous) if (!remaining.has(old.id)) old.remove()
    }
  })
}

const measure=(name,title)=>spinner(title,`<input aria-label="${title}" name="${name}" type="number" min="0" max="100" step="any" required><em>%</em>`)

function bindDial(dial,setAngle) {
  function point(e) {
    const box=dial.getBoundingClientRect()
    const x=e.clientX-box.left-box.width/2,y=e.clientY-box.top-box.height/2
    if (Math.hypot(x,y)<3) return
    const step=e.shiftKey?15:1
    setAngle(Math.round(Math.atan2(y,x)*180/Math.PI/step)*step)
  }
  dial.onpointerdown=e=>{
    if (!e.isPrimary || e.button!==0 || dial.ariaDisabled==='true') return
    dial.focus({preventScroll:true})
    dial.setPointerCapture(e.pointerId)
    point(e)
  }
  dial.onpointermove=e=>{if (dial.hasPointerCapture(e.pointerId)) point(e)}
  dial.onkeydown=e=>{
    const angle=Number(dial.ariaValueNow),step=e.shiftKey?15:1
    const next={ArrowLeft:angle-step,ArrowDown:angle-step,ArrowRight:angle+step,ArrowUp:angle+step,
      PageDown:angle-15,PageUp:angle+15,Home:0,End:359}[e.key]
    if (next===undefined) return
    e.preventDefault()
    setAngle(next)
  }
}

export function gradientEditor(editor,targets,value,original) {
  const nodes=original?.nodes.map(n=>({...n})) || []
  if (!nodes.length) nodes.push({offset:0,...colorParts(value)},{offset:1,color:'#ffe9b9',opacity:1})
  if (nodes.length===1) {
    nodes[0].offset=0
    nodes.push({...nodes[0],offset:1})
  }
  let selected=nodes[0],drag=null
  const form=document.createElement('form')
  form.className='gradient-editor'
  form.setAttribute('aria-label','Gradient fill')
  form.innerHTML=`
    <div class="gradient-heading">
      <div class="gradient-dial" role="slider" aria-label="Gradient angle dial" aria-valuemin="0" aria-valuemax="360"
        data-tip="Drag to set the angle. Hold Shift for 15° steps.">
        <span></span>
        <svg viewBox="-24 -24 48 48" aria-hidden="true">
          <path d="M0 -23v3 M23 0h-3 M0 23v-3 M-23 0h3 M15 -15l-1 1 M15 15l-1 -1 M-15 15l1 -1 M-15 -15l1 1"/>
          <g><path d="M0 0H16"/><circle r="2"/><circle cx="16" r="4"/></g>
        </svg>
      </div>
      <select class="direction" name="direction" aria-label="Direction">
        ${original?.direction==='original'?'<option value="original">Original</option>':''}
        <option value="x">Horizontal</option><option value="y">Vertical</option>
        <option value="custom">Custom</option><option value="r">Radial</option>
      </select>
      <span>Angle</span>
      ${spinner('Gradient angle','<input aria-label="Gradient angle" name="angle" type="number" placeholder="—" min="-360" max="360" step="any" required><em>°</em>')}
    </div>
    <div class="gradient-track">
      <svg class="gradient-ramp" role="img" aria-label="Gradient preview"></svg>
      <div class="gradient-nodes" role="group" aria-label="Gradient nodes"></div>
    </div>
    <div class="gradient-tools">
      <button type="button" name="add">${icon('plus',15)}Add node</button>
      <span class="spacer"></span>
      <button type="button" name="previous" aria-label="Previous node" data-tip="Previous node">${icon('chevron-left',15)}</button>
      <output aria-live="polite"></output>
      <button type="button" name="next" aria-label="Next node" data-tip="Next node">${icon('chevron-right',15)}</button>
      <button type="button" name="remove" aria-label="Delete node" data-tip="Delete node">${icon('trash-2',15)}</button>
    </div>
    <div class="gradient-fields">
      <span>Color</span>
      <div class="chip"><input type="color" aria-label="Node color" name="color">
        <input type="text" aria-label="Node hex color" name="hex" required spellcheck="false" autocomplete="off"
          pattern="#?([0-9a-fA-F]{3}|[0-9a-fA-F]{6})" maxlength="7" title="Enter a hex color such as #FF765F"></div>
      <span>Position</span>${measure('position','Node position')}
      <span>Opacity</span><input type="range" aria-label="Adjust node opacity" name="alpha" min="0" max="100">
      ${measure('opacity','Node opacity')}
    </div>
    <div class="actions">${button('close',null,'Cancel','','Cancel')}${button('gradient',null,'Apply gradient','class="primary"','Apply gradient')}</div>`
  const fields=form.elements,track=form.querySelector('.gradient-track')
  const handles=form.querySelector('.gradient-nodes'),ramp=form.querySelector('svg.gradient-ramp')
  const dial=form.querySelector('.gradient-dial')
  const draft=gradientDraft(editor,targets,value,original,nodes)
  let angle=original?.angle ?? 0,custom=preset(angle)==='custom'?angle:45
  fields.direction.value=original?.direction || 'x'
  const bar=svg('linearGradient',{id:editor.fresh()})
  const preview=svg('defs')
  ramp.append(bar,preview,svg('rect',{width:'100%',height:'100%',fill:'url(#'+bar.id+')'}))

  // The preview lives in the popup's shadow tree. Its CSS overrides only
  // the selected targets and disappears with the popup, even on Escape.
  const style=document.createElement('style')
  function renderPaint(input=null,live=true) {
    const direction=fields.direction.value,radial=direction==='r'
    dial.tabIndex=radial?-1:0
    dial.ariaDisabled=String(radial)
    dial.ariaValueNow=String(angle)
    dial.ariaValueText=angle+(angle===1?' degree':' degrees')
    dial.querySelector('g').setAttribute('transform','rotate('+angle+')')
    dial.querySelector('span').style.background=gradientCSS({nodes,direction,angle})
    for (const el of form.querySelectorAll('.gradient-heading .spinner :is(button,input)')) el.disabled=radial
    if (input!==fields.angle) fields.angle.value=radial?'':angle
    if (!live) return
    const paints=draft.paints(direction,angle)
    preview.replaceChildren(...paints.map(p=>p.g))
    const css=paints.map(({g,parts})=>parts.map(p=>p.selector).join(',')+'{fill:url(#'+g.id+')}').join('')
    if (style.textContent!==css) style.textContent=css
    if (!style.parentNode) form.append(style)
  }
  function setAngle(degrees,input) {
    angle=normalizeAngle(degrees)
    fields.direction.value=angle===original?.angle?original.direction:preset(angle)
    if (fields.direction.value==='custom') custom=angle
    renderPaint(input)
  }
  bindDial(dial,setAngle)
  fields.angle.onchange=()=>{if (!fields.angle.disabled && fields.angle.validity.valid) fields.angle.value=angle}
  function render(input=null,live=true) {
    const focus=editor.root.activeElement
    nodes.sort((a,b)=>a.offset-b.offset)
    const index=nodes.indexOf(selected)
    bar.replaceChildren(...svgStops(nodes))
    renderPaint(input,live)
    for (const [i,node] of nodes.entries()) {
      const el=node.handle
      // Keep keyboard order aligned with the stops, without interrupting
      // pointer capture while the artist drags past another stop.
      if (!drag && handles.children[i]!==el) handles.insertBefore(el,handles.children[i])
      el.style.left=percent(node.offset)+'%'
      el.style.setProperty('--node-color',node.color)
      el.style.setProperty('--node-alpha',node.opacity)
      el.setAttribute('aria-pressed',node===selected)
      el.setAttribute('aria-label','Gradient node '+(i+1)+' at '+percent(node.offset)+'%')
      el.dataset.tip=percent(node.offset)+'% · Drag to move'
    }
    if (focus===selected.handle && focus!==editor.root.activeElement) focus.focus({preventScroll:true})
    form.querySelector('output').value=(index+1)+' of '+nodes.length
    fields.remove.disabled=nodes.length<=2
    const values={color:selected.color,hex:selected.color.toUpperCase(),position:percent(selected.offset),
      alpha:percent(selected.opacity),opacity:percent(selected.opacity)}
    for (const [k,v] of Object.entries(values)) if (fields[k]!==input) fields[k].value=v
  }
  function select(node,focus=false) {
    selected=node
    render()
    if (focus) node.handle.focus({preventScroll:true})
  }
  function remove() {
    if (nodes.length<=2) return
    const i=nodes.indexOf(selected)
    selected.handle.remove()
    nodes.splice(i,1)
    select(nodes[Math.min(i,nodes.length-1)],true)
  }
  function addHandle(node) {
    const el=document.createElement('button')
    el.type='button'
    el.className='gradient-node'
    node.handle=el
    handles.append(el)
    el.onfocus=()=>{if (selected!==node) select(node)}
    el.onclick=()=>{if (selected!==node || !style.parentNode) select(node)}
    el.onpointerdown=e=>{
      if (e.button!==0 || !e.isPrimary) return
      select(node)
      el.setPointerCapture(e.pointerId)
      drag={x:e.clientX,offset:node.offset,width:track.getBoundingClientRect().width}
    }
    el.onpointermove=e=>{
      if (!drag || !el.hasPointerCapture(e.pointerId)) return
      node.offset=round(unit(drag.offset+(e.clientX-drag.x)/drag.width),3)
      render()
    }
    el.onlostpointercapture=()=>{
      drag=null
      select(node,true)
    }
    el.onkeydown=e=>{
      const step=e.shiftKey?.1:.01
      const next={ArrowLeft:node.offset-step,ArrowRight:node.offset+step,Home:0,End:1}[e.key]
      if (next===undefined) return
      e.preventDefault()
      node.offset=round(unit(next),6)
      select(node,true)
    }
  }
  nodes.forEach(addHandle)
  fields.add.onclick=()=>{
    const node=midpoint(nodes)
    nodes.push(node)
    addHandle(node)
    select(node,true)
  }
  fields.remove.onclick=remove
  const step=d=>select(nodes[(nodes.indexOf(selected)+d+nodes.length)%nodes.length])
  fields.previous.onclick=()=>step(-1)
  fields.next.onclick=()=>step(1)
  form.oninput=e=>{
    const input=e.target
    if (!input.validity.valid) return
    if (input===fields.angle) return setAngle(input.valueAsNumber,input)
    if (input===fields.direction) {
      angle={x:0,y:90,custom,original:original?.angle,r:angle}[input.value]
      return renderPaint()
    }
    if (input===fields.hex) selected.color=colorParts('#'+input.value.replace(/^#/,'')).color
    if (input===fields.color) selected.color=input.value
    if (input===fields.position) selected.offset=round(input.valueAsNumber/100,6)
    if (input===fields.opacity || input===fields.alpha) selected.opacity=round(input.valueAsNumber/100,6)
    render(input)
  }
  form.onkeydown=e=>{
    if (e.key==='Escape') return
    e.stopPropagation()
    if (e.target===fields.angle && ['ArrowUp','ArrowDown'].includes(e.key)) {
      e.preventDefault()
      return setAngle(angle+(e.key==='ArrowUp'?1:-1)*(e.shiftKey?15:1))
    }
    if (['Delete','Backspace'].includes(e.key) && e.target.matches('button')) {
      e.preventDefault()
      return remove()
    }
    if (e.key==='Enter' && e.target.matches('input[type=text],input[type=number]')) {
      e.preventDefault()
      if (!e.target.reportValidity()) return
      if (e.target===fields.angle) dial.focus({preventScroll:true})
      else select(selected,true)
    }
  }
  form.onsubmit=e=>{
    e.preventDefault()
    const direction=fields.direction.value
    editor.closePopup()
    if (draft.unchanged(direction,angle) && nodes.length===original.nodes.length &&
        nodes.every((n,i)=>['color','opacity','offset'].every(k=>n[k]===original.nodes[i][k]))) return
    applyGradient(editor,targets,draft.paints(direction,angle))
  }
  // Switching from a solid explicitly previews the proposed gradient.
  // Opening an existing gradient leaves its original SVG paint untouched.
  render(null,!original)
  return form
}
