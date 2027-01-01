import {clamp,defs,inherited,references,round,svg} from './svg.js'
import {button,icon} from './shell.js'

const isGradient=el=>['linearGradient','radialGradient'].includes(el?.localName)
const unit=n=>clamp(n,0,1)
const percent=n=>round(n*100,3)
const byte=v=>Math.round(v).toString(16).padStart(2,'0')
const hex=values=>'#'+values.map(byte).join('')
let colorContext

// Use the browser's color parser for names, rgb(), short hex and embedded alpha.
// Store the combined alpha separately so a fully transparent node keeps its hue.
function nodeColor(value) {
  if (!colorContext) {
    const canvas=document.createElement('canvas')
    canvas.width=canvas.height=1
    colorContext=canvas.getContext('2d')
  }
  const ctx=colorContext
  ctx.fillStyle='#9581fb'
  ctx.fillStyle=value
  const color=ctx.fillStyle
  if (color.startsWith('#')) return {color,opacity:1}
  const rgba=color.match(/^rgba?\((.*)\)$/)?.[1].split(',').map(Number)
  if (rgba) return {color:hex(rgba.slice(0,3)),opacity:rgba[3]??1}
  ctx.clearRect(0,0,1,1)
  ctx.fillRect(0,0,1,1)
  const [r,g,b,a]=ctx.getImageData(0,0,1,1).data
  return {color:hex([r,g,b]),opacity:a/255}
}

function fraction(value,fallback=0) {
  const n=parseFloat(value)
  return Number.isFinite(n)?n/(value.trim().endsWith('%')?100:1):fallback
}

export function readGradient(source,art) {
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
  const attr=k=>chain.find(g=>g.hasAttribute(k))?.getAttribute(k)
  const stops=chain.find(g=>g.querySelector(':scope > stop'))?.querySelectorAll(':scope > stop') || []
  const nodes=[]
  for (const stop of stops) {
    const style=getComputedStyle(stop)
    const node=nodeColor(style.stopColor)
    node.opacity=round(node.opacity*unit(fraction(style.stopOpacity,1)),6)
    // SVG clamps each stop to the previous offset. Equal offsets are valid.
    node.offset=Math.max(nodes.at(-1)?.offset || 0,unit(fraction(stop.getAttribute('offset'))))
    nodes.push(node)
  }
  const dx=fraction(attr('x2'),1)-fraction(attr('x1'))
  const dy=fraction(attr('y2'))-fraction(attr('y1'))
  const direction=source.localName==='radialGradient'?'r':attr('gradientTransform')?'original':
    dy===0 && dx>0?'x':dx===0 && dy>0?'y':'original'
  return {source,nodes,direction}
}

export function gradientCSS({nodes,direction}) {
  const stops=nodes.map(n=>n.color+byte(n.opacity*255)+' '+percent(n.offset)+'%')
  const mode={x:'linear-gradient(to right',y:'linear-gradient(to bottom',r:'radial-gradient(closest-side',original:'linear-gradient(130deg'}
  return stops.length>1?mode[direction]+','+stops.join(',')+'), var(--checks)':nodes[0]?.color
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

function gradientElement(original,direction,nodes,id) {
  // Preserve imported coordinates, transforms, units and spread settings
  // unless the artist explicitly chose a different direction.
  const g=original?.direction===direction?original.source.cloneNode(false):
    direction==='r'?svg('radialGradient'):svg('linearGradient',{x2:direction==='x'?1:0,y2:direction==='y'?1:0})
  g.id=id
  g.append(...svgStops(nodes))
  return g
}

function applyGradient(editor,targets,original,direction,nodes) {
  editor.edit('Apply gradient',()=>{
    editor.requireEdit(targets)
    const old=original?.source
    const gradient=gradientElement(original,direction,nodes,editor.fresh())
    for (const el of targets) el.setAttribute('fill','url(#'+gradient.id+')')
    // Only replace an unshared definition. Other fills, strokes and linked
    // gradients must keep the original paint, including on locked layers.
    if (old?.parentElement.localName==='defs' && !old.querySelector('[id]') && !references(editor.art).has(old.id)) {
      gradient.id=old.id
      old.replaceWith(gradient)
      for (const el of targets) el.setAttribute('fill','url(#'+gradient.id+')')
    } else defs(editor.art).append(gradient)
  })
}

const measure=(name,title)=>`<label class="number"><input aria-label="${title}" name="${name}" type="number" min="0" max="100" step="any" required><em>%</em></label>`

export function gradientEditor(editor,targets,value,original) {
  const nodes=original?.nodes.map(n=>({...n})) || []
  if (!nodes.length) nodes.push({offset:0,...nodeColor(value)},{offset:1,color:'#ffe9b9',opacity:1})
  if (nodes.length===1) {
    nodes[0].offset=0
    nodes.push({...nodes[0],offset:1})
  }
  let selected=nodes[0],drag=null
  const form=document.createElement('form')
  form.className='gradient-editor'
  form.setAttribute('aria-label','Gradient fill')
  form.innerHTML=`
    <label class="gradient-heading">Direction
      <select class="direction" name="direction" aria-label="Direction">
        ${original?.direction==='original'?'<option value="original">Original angle</option>':''}
        <option value="x">Horizontal</option><option value="y">Vertical</option><option value="r">Radial</option>
      </select>
    </label>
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
  fields.direction.value=original?.direction || 'x'
  const bar=svg('linearGradient',{id:editor.fresh()}),previewId=editor.fresh()
  const preview=svg('defs')
  ramp.append(bar,preview,svg('rect',{width:'100%',height:'100%',fill:'url(#'+bar.id+')'}))

  // The preview lives in the popup's shadow tree. Its CSS overrides only
  // the selected targets and disappears with the popup, even on Escape.
  const style=document.createElement('style')
  const selectors=targets.map(el=>'.paper > svg #'+CSS.escape(el.id)).join(',')
  style.textContent=selectors+'{fill:url(#'+previewId+')}'
  function render(input=null,live=true) {
    const focus=editor.root.activeElement
    nodes.sort((a,b)=>a.offset-b.offset)
    const index=nodes.indexOf(selected)
    bar.replaceChildren(...svgStops(nodes))
    if (live) {
      preview.replaceChildren(gradientElement(original,fields.direction.value,nodes,previewId))
      if (!style.parentNode) form.append(style)
    }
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
    if (input===fields.hex) selected.color=nodeColor('#'+input.value.replace(/^#/,'')).color
    if (input===fields.color) selected.color=input.value
    if (input===fields.position) selected.offset=round(input.valueAsNumber/100,6)
    if (input===fields.opacity || input===fields.alpha) selected.opacity=round(input.valueAsNumber/100,6)
    render(input)
  }
  form.onkeydown=e=>{
    if (e.key==='Escape') return
    e.stopPropagation()
    if (['Delete','Backspace'].includes(e.key) && e.target.matches('button')) {
      e.preventDefault()
      return remove()
    }
    if (e.key==='Enter' && e.target.matches('input[type=text],input[type=number]')) {
      e.preventDefault()
      if (e.target.reportValidity()) select(selected,true)
    }
  }
  form.onsubmit=e=>{
    e.preventDefault()
    const direction=fields.direction.value
    editor.closePopup()
    if (original?.direction===direction && nodes.length===original.nodes.length &&
        nodes.every((n,i)=>['color','opacity','offset'].every(k=>n[k]===original.nodes[i][k])) &&
        targets.every(el=>inherited(el,'fill',null)===value)) return
    applyGradient(editor,targets,original,direction,nodes)
  }
  // Switching from a solid explicitly previews the proposed gradient.
  // Opening an existing gradient leaves its original SVG paint untouched.
  render(null,!original)
  return form
}
