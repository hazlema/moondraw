import {esc,round,clamp,refId,localMatrix,corners,pointsBox,nameOf,hidden,list,frameType,frameBase,insideFrame,isShape} from './svg.js'
import {button,icon,tools,alignments,spinner} from './shell.js'
import {normColor,plainColor} from './colors.js'
import {swatchNavigation} from './swatches.js'
import {renderTypeControls} from './type-controls.js'
import {layerChildren,canContain,clipTarget} from './layers.js'
import {operations,bounds} from './paths.js'
import {prepareBuilder} from './builder.js'
import {readShape,reshape} from './shapes.js'
import {gridBasis,snapPresets,presetName,applyPreset} from './grid.js'
import {readGradient,gradientCSS,gradientEditor} from './gradient.js'
import {effectNames,effectAttrs,effectNumber,readEffects,changeEffect,hasSavedEffects} from './effects.js'

const numeral=(key,title,value,{label='',unit='px',step=1,min=-1e6,max=1e6}={})=>spinner(title,
  `<span>${esc(label)}</span><input aria-label="${esc(title)}" type="number" min="${min}" max="${max}" step="${step}" data-field="${key}" value="${round(value,2)}"><em>${esc(unit)}</em>`)
const percentage={unit:'%',min:0,max:100}
export const optionList=(items,value)=>Object.entries(items).map(([key,label])=>`<option value="${esc(key)}" ${key===value?'selected':''}>${esc(label)}</option>`).join('')
const colorOf=value=> {
  const color=normColor(value)
  return /^#[a-f0-9]{6}$/i.test(color)?color:'#9581fb'
}
const commonValue=values=>values.every(v=>v===values[0])?values[0]:null
const none='linear-gradient(135deg, white 45%,#ea4562 46% 54%,white 55%)'
const check=(key,label,val)=>`<label class="check"><input type="checkbox" data-setting="${key}" ${val?'checked':''}>${esc(label)}</label>`
const settingsField=(key,label,value,min,max,step=1)=>`<div class="field">${label}
  ${spinner(label,`<input type="number" aria-label="${label}" data-setting="${key}" min="${min}" max="${max}" step="${step}" value="${value}">`)}</div>`
const settingSelect=(key,label,choices,value)=>`<label class="field">${label}<select data-setting="${key}">${optionList(choices,value)}</select></label>`
const countField=(key,label)=>`<div class="shape-count"><span>${label}</span><div class="stepper">
  ${button('shape-less','minus','Decrease '+label.toLowerCase(),'','',14)}
  <input type="number" aria-label="${label}" data-field="${key}" min="3" max="32" step="1">
  ${button('shape-more','plus','Increase '+label.toLowerCase(),'','',14)}</div></div>`
const compactLabels={rx:'Rx',ry:'Ry',inner:'Inner',radius:'Radius',length:'L','line-angle':'∠'}
const dimension=(key,label,{min=0,max=1e7,unit='px',step=1,slider=''}={})=>`<div class="dimension"><span data-compact="${compactLabels[key]||label}">${label}</span>${slider}
  ${spinner(label,`<input type="number" aria-label="${label}" data-field="${key}" min="${min}" max="${max}" step="${step}"><span>${unit}</span>`,'measure')}</div>`
const smoothing=dimension('smooth','Smoothing',{min:.1,max:12,unit:'',step:.1})
const shapeControls={
  star:countField('tips','Points')+dimension('inner','Inner radius',{min:1,max:99,unit:'%',
    slider:'<input type="range" data-field="inner-slider" aria-label="Adjust inner radius" min="1" max="99">'}),
  polygon:countField('sides','Sides'),
  rect:dimension('radius','Corner radius'),
  ellipse:dimension('rx','Radius X')+dimension('ry','Radius Y'),
  circle:dimension('r','Radius'),
  line:dimension('length','Length')+dimension('line-angle','Angle',{min:-360,max:360,unit:'°'})
}
const effectSwatch=colors=>colors.length>1?`linear-gradient(135deg,${colors[0]} 50%,${colors[1]} 50%)`:colors[0]||''

// Keep these controls mounted. Committing a number on blur must not remove
// the checkbox or field that the user is in the middle of clicking.
function mountEffectList(editor,wrap) {
  const rows=Object.entries(effectNames).map(([type,name])=>`<div class="effect-row">
    <label><input type="checkbox" value="${type}" aria-label="${name}"></label>
    <button type="button" aria-label="${name}">${name}<span class="spacer"></span><i></i><small></small></button>
  </div>`).join('')
  wrap.innerHTML=`<div class="effect-list" role="group" aria-label="Layer effects">${rows}</div>
    <div class="effect-settings" role="group"></div>
    <div class="effect-footer"><span class="spacer"></span><button type="button" aria-label="Clear all effects">Clear all</button></div>`
  const group=wrap.querySelector('.effect-list')
  for (const line of group.children) {
    const box=line.querySelector('input'),name=line.querySelector('button')
    box.onchange=()=>{
      if (box.checked) editor.effectType=box.value
      if (!changeEffect(editor,box.value,{enabled:box.checked})) editor.renderEffects(wrap)
    }
    name.onclick=()=>{
      if (!box.checked) return box.click()
      editor.effectType=box.value
      editor.renderEffects(wrap)
    }
  }
  group.onkeydown=e=>{
    const line=e.target.closest('.effect-row'),first=group.firstElementChild,last=group.lastElementChild
    const next={ArrowUp:line.previousElementSibling||last,ArrowDown:line.nextElementSibling||first,Home:first,End:last}[e.key]
    if (next) {
      e.preventDefault()
      const target=next.querySelector(e.target.localName)
      target.focus()
      if (target.localName==='button' && next.querySelector('input').checked) target.click()
    } else if (e.key==='ArrowLeft' || e.key==='ArrowRight') {
      e.preventDefault()
      line.querySelector(e.key==='ArrowLeft'?'input':'button').focus()
    } else if (e.key===' ' && e.target.localName==='button') {
      e.preventDefault()
      line.querySelector('input').click()
    }
  }
  wrap.querySelector('.effect-footer button').onclick=()=>changeEffect(editor,null)
  return group
}

function renderEffectFields(fields,current) {
  fields.hidden=!current
  const type=current?.type || ''
  if (fields.dataset.type!==type) {
    fields.dataset.type=type
    fields.setAttribute('aria-label',current?current.name+' settings':'')
    let html=current?`<div class="prop"><span>Radius</span>${numeral('blur','Radius',0,{step:.1,min:.1,max:160})}</div>`:''
    if (current && type!=='blur') html+=`<div class="prop"><span>Color</span>
      <label class="effect-color"><i><input type="color" aria-label="Effect color" data-field="effect-color"></i><span></span></label>
      ${numeral('effect-alpha','Effect opacity',0,percentage)}</div>`
    if (type==='shadow') html+=`<div class="prop"><span>Offset</span>${numeral('effect-x','X offset',0,{label:'X'})}${numeral('effect-y','Y offset',0,{label:'Y'})}</div>`
    fields.innerHTML=html
  }
  if (!current) return
  const {parts,colors}=current
  for (const input of fields.querySelectorAll('input[type=number]')) {
    const value=commonValue(parts.map(el=>effectNumber(el,input.dataset.field)))
    input.value=value===null?'':round(value,2)
    input.placeholder=value===null?'—':''
    input.ariaDescription=value===null?'Mixed values':null
  }
  if (colors.length) {
    const picker=fields.querySelector('.effect-color')
    const input=picker.querySelector('input')
    input.value=colors[0]
    input.ariaDescription=colors.length>1?'Mixed colors':null
    picker.querySelector('i').style.background=effectSwatch(colors)
    picker.querySelector('span').textContent=colors.length>1?'Mixed':colors[0].toUpperCase()
  }
}

function thumbnailViewBox(el) {
  let b
  if (frameType(el)) b=bounds(el,el.parentNode)
  else {
    const {x,y,width,height}=el.getBBox(),m=localMatrix(el)
    b=pointsBox(corners({x,y,r:x+width,b:y+height}).map(p=>m.transformPoint(p)))
  }
  if (!b.w && !b.h) return null
  const margin=Math.max(.1,Math.max(b.w,b.h)*.07)
  return [b.x-margin,b.y-margin,b.w+2*margin,b.h+2*margin].join(' ')
}
export const panelMethods={
  updateStatus() {
    const name=tools[this.tool]
    if (!name) return
    if (this.typing) {
      this.$('.status').innerHTML=this.typing.run?'<b>Text segment</b>Enter to finish. Esc to cancel.':
        '<b>Text</b>Enter for a new line. Ctrl+Enter or Cmd+Enter to finish. Esc to cancel.'
      return
    }
    if (this.tool==='node' && this.nodeSelection.length) {
      const count=this.nodeSelection.length
      this.$('.status').innerHTML=`<b>${count} ${count===1?'node':'nodes'} selected</b>Drag a selected node to move. Shift-click to toggle. Esc clears the selection.`
      return
    }
    if (this.tool==='builder') {
      const hint=this.builder.hint || (this.builderMode==='remove'?'Click or drag to remove regions. Undo restores the last stroke.':name[3])
      this.$('.status').innerHTML='<b>Shape Builder</b>'+esc(hint)
      return
    }
    this.$('.status').innerHTML=`<b>${esc(this.inside?'Draw inside':name[1])}</b>${esc(this.inside?'Draw or drop layers inside. Press Esc to finish.':name[3])}`
  },
  refresh() {
    const focus=this.root.activeElement
    this.renderPages()
    prepareBuilder(this)
    this.updateStatus()
    this.$('.resolution').textContent=`${round(this.page.w,2)} × ${round(this.page.h,2)} px`
    this.updatePrompt()
    const current=this.displayStyle()
    for (const k of ['fill','stroke']) this.$(`.wells [data-cmd="paint-${k}"]`).style.background=this.paintCSS(current[k])
    if (!this.space) this.view.style.cursor=({select:'default',hand:'grab',zoom:'zoom-in',node:'default',text:'text'})[this.tool]||'crosshair'
    this.renderOptions()
    for (const btn of this.root.querySelectorAll('.tool,header [data-cmd],.bar [data-cmd]:not(.stepper *),.tabs [data-cmd]')) {
      const key=btn.dataset.cmd
      const active=this.toggled(key)
      if (active!==undefined) btn.setAttribute('aria-pressed',active)
      btn.disabled=this.disabled(key)
    }
    this.renderLayers()
    this.renderInspector()
    this.renderOverlay()
    // Sidebar rows and fields are rebuilt here. If the clicked element
    // disappears, shortcuts should still belong to this editor instance.
    if (focus && (!focus.isConnected || focus.disabled) && !this.$('dialog').open)
      this.view.focus({preventScroll:true})
  },
  toggled(key) {
    if (key.startsWith('tool-')) return this.tool===key.slice(5)
    if (key.startsWith('tab-')) return this.property===key.slice(4)
    return ({grid:this.grid.show,snap:this.snap.on,inside:!!this.inside,layers:!this.historyTab,history:this.historyTab,
      rulers:this.rulers,transparent:this.transparent})[key]
  },
  disabled(key) {
    if (key==='close-page') return this.pages.length<=1
    const nodes=this.selected(),single=nodes.length===1?nodes[0]:null
    if (key==='undo') return !this.undoStack.length
    if (key==='redo') return !this.redoStack.length
    if (['delete-node','smooth-node','corner-node'].includes(key)) return !this.nodeIndex
    if (key in operations) {
      if (!nodes.every(isShape)) return true
      if (key==='convert') return !nodes.length
      if (key==='breakapart') return !single
      return ['division','cutpath','difference'].includes(key)?nodes.length!==2:nodes.length<2
    }
    if (key==='inside') return !this.inside && !canContain(single)
    if (key==='clip') return nodes.length<2
    if (key==='mask') return nodes.length!==2
    if (key==='release') return !insideFrame(nodes[0])
    if (key==='group') return nodes.length<2
    if (key==='ungroup') return !nodes.length || !nodes.every(el=>el.localName==='g' && !frameType(el))
    if (['delete','cut','copy','duplicate','front','raise','lower','back','flip-x','flip-y','fitselection','alignMenu'].includes(key)) return !nodes.length
    return false
  },
  selectedShape() {
    if (this.selection.length!==1 || !['select','star','polygon','rect','ellipse','line'].includes(this.tool)) return
    const node=this.selected()[0]
    const el=frameType(node)?frameBase(node):node
    if (!this.canEdit([el])) return
    const shape=readShape(el,this.art)
    if (shape && (this.tool==='select' || this.tool===(shape.type==='circle'?'ellipse':shape.type))) return shape
  },
  renderOptions() {
    const shape=this.selectedShape()
    const kind=this.textTarget()?'text':shape?.type || this.tool
    const name=kind==='circle'?['circle','Circle']:tools[kind]
    this.$('.tool-name').innerHTML=icon(name[0],17)+' '+name[1]
    const wrap=this.$('.tool-options')
    if (shape || ['star','polygon','rect'].includes(kind)) {
      // Keep inputs mounted while stepping through values with the keyboard.
      if (wrap.dataset.shape!==kind) {
        wrap.dataset.shape=kind
        wrap.innerHTML=shapeControls[kind]+'<i class="sep"></i>'
      }
      for (const input of wrap.querySelectorAll('input')) {
        const key=input.type==='range'?'inner':input.dataset.field
        input.value=round((shape || this)[key],2)
      }
      const count=wrap.querySelector('.stepper input')
      if (count) {
        wrap.querySelector('[data-cmd=shape-less]').disabled=+count.value<=+count.min
        wrap.querySelector('[data-cmd=shape-more]').disabled=+count.value>=+count.max
      }
      return
    }
    delete wrap.dataset.shape
    if (kind==='text') return renderTypeControls(this,wrap)
    if (kind==='builder') {
      const count=this.builder.map?.areas.length
      const info=this.builder.hint || count+(count===1?' region':' regions')
      wrap.innerHTML=`<div class="builder-modes" role="group" aria-label="Shape Builder mode">
        ${button('builder-merge','plus','Merge regions','','Merge',15)}
        ${button('builder-remove','minus','Remove regions  Alt','','Remove',15)}
        </div><i class="sep"></i>${button('builder-done','check','Finish Shape Builder  V','','Done',15)}
        <span class="builder-info">${esc(info)}</span>`
      return
    }
    const content=({
      pencil:smoothing,
      node:button('corner-node',null,'Make corner','','Corner')+button('smooth-node',null,'Smooth node','','Smooth')+button('delete-node','trash-2','Delete node')
    })[this.tool] || ''
    wrap.innerHTML=content?content+'<i class="sep"></i>':''
    if (this.tool==='pencil') wrap.querySelector('input').value=this.smooth
  },
  changeShape(input,preview=false) {
    const key=input.type==='range'?'inner':input.dataset.field
    if (!Number.isFinite(input.valueAsNumber)) return this.renderOptions()
    let value=clamp(input.valueAsNumber,+input.min,+input.max)
    if (['tips','sides','inner'].includes(key)) value=Math.round(value)
    if (['rx','ry','r','length'].includes(key)) value=Math.max(.01,value)
    const shape=this.selectedShape()
    if (preview) {
      this.$('.tool-options [data-field=inner]').value=value
      if (shape) {reshape(shape,key,value);this.renderOverlay()}
      return
    }
    if (this.tool!=='select' && ['tips','sides','inner','radius'].includes(key)) this[key]=value
    if (!shape) return this.renderOptions()
    this.edit('Change '+shape.type,()=>{this.requireEdit([shape.el]);reshape(shape,key,value)})
  },
  updateDragThumbnails(d) {
    // Each <use> follows its source immediately. Keep its viewport in sync
    // without rebuilding the layer list or disturbing its scroll position.
    if (!d.thumbnails) {
      const affected=new Map()
      for (let el of this.selected()) {
        for (;el && el!==this.art;el=el.parentElement) if (el.id) affected.set(el.id,el)
      }
      d.thumbnails=[]
      for (const use of this.$('.tree').querySelectorAll('.thumb use')) {
        const el=affected.get(use.getAttribute('href').slice(1))
        if (el) d.thumbnails.push({el,svg:use.ownerSVGElement})
      }
    }
    // Batch geometry reads before updating any of the SVG viewports.
    const boxes=d.thumbnails.map(({el})=>thumbnailViewBox(el))
    d.thumbnails.forEach(({svg},i)=>{if (boxes[i]) svg.setAttribute('viewBox',boxes[i])})
  },
  renderLayers() {
    const panel=this.$('.tree')
    if (this.historyTab) {
      const names=['Opened drawing',...this.undoStack.map(s=>s.label),...this.redoStack.map(s=>s.label).reverse()]
      const cursor=this.undoStack.length
      panel.innerHTML=names.map((name,i)=>`<button class="history ${i===cursor?'active':i>cursor?'future':''}" data-time="${i}">${icon(i===cursor?'check':'history',14)}${esc(name)}</button>`).reverse().join('')
      return
    }
    const rows=[]
    const visit=(el,depth)=>{
      const nodes=layerChildren(el)
      const open=this.expanded.has(el.id)
      const locked=this.locked(el)
      const frame=frameType(el)
      const selected=this.selection.includes(el.id)
      const vb=thumbnailViewBox(el)
      const edge=frameType(clipTarget(el)) || (el.id===this.inside && 'clip')
      const folder=!edge && el.localName==='g'
      const name=nameOf(el)
      const thumbTip=edge?'Drop inside this '+edge:
        (folder?'Move into folder.':'Clip inside this shape.')+' Shift-drop to use the dragged layer as a mask.'
      const folderIcon=folder?`<span role="img" aria-label="Group folder" data-tip="${nodes.length?'Group folder. Select it and press D to clip inside.':'Empty group folder'}">${icon(open?'folder-open':'folder',14)}</span>`:''
      rows.push(`<div class="row${this.visible(el)?'':' dim'}${selected?' selected':''}${el.id===this.inside?' target':''}" data-layer="${esc(el.id)}" ${depth?'data-sub':''} style="--depth:${Math.min(depth,7)}" tabindex="0" role="treeitem" aria-selected="${selected}" aria-label="${esc(name)}" draggable="${!locked}">
       ${nodes.length ? button('expand',open?'chevron-down':'chevron-right',open?'Collapse':'Expand','class="arrow"','',14):'<span class="arrow"></span>'}
       <div class="thumb" data-tip="${thumbTip}">${vb?`<svg viewBox="${vb}" aria-hidden="true"><use href="#${esc(el.id)}"/></svg>`:folderIcon}</div>
       <span class="layer-name">${esc(name)}</span>
       ${frame?button('release-frame',null,'Release '+frame,`class="frame-badge" ${this.canEdit([el])?'':'disabled'}`,frame==='mask'?'Mask':'Clip'):
         edge?icon(edge==='mask'?'mask':'inside',14):vb?folderIcon:''}
       ${button('lock',locked?'lock':'lock-open',locked?'Unlock':'Lock',`class="flag ${locked?'':'unlocked'}"`,'',14)}
       ${button('visible',hidden(el)?'eye-off':'eye',hidden(el)?'Show':'Hide','class="flag"','',15)}
      </div>`)
      if (open) nodes.reverse().forEach(child=>visit(child,depth+1))
    }
    list(this.art).reverse().forEach(el=>visit(el,0))
    panel.innerHTML=rows.join('') || '<p class="empty">Draw a shape or place an image to add your first layer.</p>'
    if (this.selection.join(',')!==this.lastSelection) {
      const row=panel.querySelector('.selected')
      if (row && (row.offsetTop<panel.scrollTop || row.offsetTop+row.offsetHeight>panel.scrollTop+panel.clientHeight))
        row.scrollIntoView({block:'nearest'})
      this.lastSelection=this.selection.join(',')
    }
  },
  paintCSS(value) {
    if (value==='none') return none
    const paint=this.find(refId(value))
    const gradient=paint && readGradient(paint,this.art,this.gradientTargets()[0])
    if (gradient) return gradientCSS(gradient) || '#9899a2'
    return plainColor(value)?value:'#9899a2'
  },
  renderSwatches(host,target,value,sidebar=false) {
    // Keep long palettes mounted and scrolled to the same row while painting.
    let grid=host.querySelector('.swatches')
    if (!grid) {
      host.insertAdjacentHTML('beforeend',`<div class="subhead swatch-head">Swatches
        ${sidebar?button('paint-target','chevron-down','Switch between fill and stroke','','Fill',13):''}
        <span class="spacer"></span>
        ${button('palette-add','plus','Add to swatches','','',16)}
        ${button('palette-edit','swatch-book','Edit swatches','','Edit',14)}
      </div><div class="swatches"></div>`)
      grid=host.lastElementChild
      swatchNavigation(grid)
    }
    const current=normColor(value)
    const add=host.querySelector('[data-cmd=palette-add]')
    add.ariaLabel=add.dataset.tip=refId(value)?'Add gradient colors to swatches':'Add current '+target+' to swatches'
    add.disabled=current==='none'
    if (grid.palette!==this.palette || grid.dataset.target!==target) {
      if (sidebar) host.querySelector('[data-cmd=paint-target] span').textContent=target==='fill'?'Fill':'Stroke'
      grid.palette=this.palette
      grid.dataset.target=target
      grid.innerHTML=['none',...this.palette].map(c=>`<button tabindex="-1" data-cmd="swatch-${target}" data-color="${c}" aria-label="${c==='none'?'No paint':c}" data-tip="${c==='none'?'No paint':c}" style="background:${c==='none'?none:c}"></button>`).join('')
    }
    const previous=grid.querySelector('.chosen')
    const index=this.palette.indexOf(current)
    const chosen=current==='none'?grid.firstElementChild:index>=0?grid.children[index+1]:null
    if (previous!==chosen) {
      previous?.classList.remove('chosen')
      chosen?.classList.add('chosen')
    }
    if (!grid.contains(this.root.activeElement)) {
      const entry=grid.querySelector('[tabindex="0"]')
      const next=chosen || grid.firstElementChild
      if (entry!==next) {
        if (entry) entry.tabIndex=-1
        next.tabIndex=0
      }
    }
  },
  renderInspector() {
    const wrap=this.$('.inspector')
    if (this.property==='style') {
      const current=this.displayStyle()
      const chip=k=>{
        const val=current[k]
        const name=val==='none'?'None':refId(val)?'Gradient':(normColor(val)||val).toUpperCase()
        return `<div class="chip"><button class="swatch" data-cmd="paint-${k}" data-tip="Choose ${k}" aria-label="Choose ${k}" style="background:${this.paintCSS(val)}"></button><input type="text" data-field="${k}" aria-label="${k} value" value="${esc(name)}" spellcheck="false"><button class="more" data-cmd="paint-${k}" aria-label="Edit ${k}">${icon('chevron-down',13)}</button></div>`
      }
      if (!wrap.querySelector('.paint-fields')) wrap.innerHTML='<div class="paint-fields"></div>'
      wrap.firstElementChild.innerHTML=`<div class="prop"><span>Fill</span>${chip('fill')}${button('swap','arrow-down-up','Swap fill and stroke  X','class="plain"','',15)}</div>
        <div class="prop"><span>Stroke</span>${chip('stroke')}${numeral('stroke-width','Stroke width',parseFloat(current['stroke-width']),{step:.5,min:0,max:500})}</div>
        <div class="prop"><span>Opacity</span><input type="range" data-field="opacity" aria-label="Opacity" min="0" max="100" value="${round(current.opacity*100)}">
          ${numeral('alpha','Opacity',current.opacity*100,percentage)}</div>`
      this.renderSwatches(wrap,this.paintTarget,current[this.paintTarget],true)
    } else if (this.property==='transform') {
      const b=this.box()
      if (!b) {
        wrap.innerHTML=`<p class="hint">Canvas size</p><div class="line">${round(this.page.w)} × ${round(this.page.h)} px ${button('document','settings-2','Document settings')}</div><p class="hint">Select artwork to position, scale or rotate it.</p>`
        return
      }
      wrap.innerHTML=`<div class="fields">${numeral('x','X',b.x,{label:'X'})}${numeral('y','Y',b.y,{label:'Y'})}
      ${numeral('w','Width',b.w,{label:'W',min:.01,step:'any'})}${numeral('h','Height',b.h,{label:'H',min:.01,step:'any'})}
      ${numeral('angle','Rotation',this.angle(),{label:'↻',unit:'°'})}
      <div>${button('ratio',this.ratio?'link':'unlink','Lock proportions',`aria-pressed="${this.ratio}"`)}${button('flip-x','flip-horizontal-2','Flip horizontally')}${button('flip-y','flip-vertical-2','Flip vertically')}</div></div>
      <div class="subhead">Align to ${this.selection.length===1?'page':'selection'}</div>
      <div class="line">${alignments.map(([key,name,glyph])=>button('align-'+key,'align-'+glyph,name)).join('')}</div>`
    } else this.renderEffects(wrap)
  },
  renderEffects(wrap) {
    const nodes=this.selected()
    if (!nodes.length) {
      wrap.innerHTML='<p class="empty">Select objects or groups to add an effect.</p>'
      return
    }
    const stacks=nodes.map(el=>readEffects(this,el))
    const rows=Object.entries(effectNames).map(([type,name])=>{
      const active=stacks.map(stack=>stack.parts[type]).filter(Boolean)
      const parts=[...new Set(active)]
      const count=active.length,all=count===nodes.length
      const radius=commonValue(parts.map(el=>Number(el.getAttribute('stdDeviation'))))
      const colors=type==='blur'?[]:[...new Set(parts.map(el=>colorOf(el.getAttribute('flood-color'))))]
      return {type,name,parts,colors,radius,all,count}
    })
    const current=rows.find(row=>row.all && row.type===this.effectType) || rows.find(row=>row.all)
    this.effectType=current?.type || null
    const group=wrap.querySelector('.effect-list') || mountEffectList(this,wrap)
    for (const [i,row] of rows.entries()) {
      const {all,count,name,colors,radius}=row
      const line=group.children[i],box=line.querySelector('input'),button=line.querySelector('button')
      box.checked=all
      box.indeterminate=count>0 && !all
      box.ariaDescription=box.indeterminate?count+' of '+nodes.length+' layers':null
      button.setAttribute('aria-pressed',row===current)
      button.dataset.tip=(all?'Edit ':'Enable ')+name.toLowerCase()+(box.indeterminate?' on all layers':'')
      const chip=line.querySelector('i')
      chip.hidden=!all || !colors.length
      chip.style.background=effectSwatch(colors)
      line.querySelector('small').textContent=!count?'':!all?count+' of '+nodes.length:radius===null?'Mixed':round(radius,2)+' px'
    }
    renderEffectFields(wrap.querySelector('.effect-settings'),current)
    const imported=stacks.some(s=>s.imported)
    const footer=wrap.querySelector('.effect-footer')
    footer.querySelector('span').textContent=imported?'Imported filter':nodes.length>1?nodes.length+' layers selected':''
    footer.querySelector('button').hidden=!imported && !rows.some(row=>row.count) && !nodes.some(hasSavedEffects)
  },
  stepNumber(input,direction,keyboard=false) {
    if (input.disabled) return
    // Committing a field can rebuild the inspector or the grid popup.
    const active=this.root.activeElement
    const attr=input.dataset.setting?'data-setting':'data-field'
    const current=()=>input.isConnected?input:this.$(`input[${attr}="${input.getAttribute(attr)}"]`)
    if (active!==input && active?.matches('input[data-field],.spinner input')) {
      active.blur()
      input=current()
      if (!input) return
    }
    // Nudge relative to the entered value, preserving fractional positions.
    const delta=direction*(Number(input.step)||1)
    const adjust=value=>clamp(round(value+delta,6),+input.min,+input.max)
    if (!input.value && input.closest('.effect-settings')) {
      // A dash represents several values. Nudge each from its own starting point.
      return changeEffect(this,this.effectType,{key:input.dataset.field,adjust})
    }
    const next=adjust(Number(input.value))
    if (input.valueAsNumber===next) return
    input.value=next
    input.dispatchEvent(new Event('input',{bubbles:true}))
    // Blurring a hand-typed number already emits change. Commit only once.
    let changed=false
    const mark=()=>{changed=true}
    if (active===input) {
      input.addEventListener('change',mark)
      input.blur()
      input.removeEventListener('change',mark)
    }
    if (!changed) input.dispatchEvent(new Event('change',{bubbles:true}))
    if (keyboard) current()?.focus({preventScroll:true})
  },
  applyField(input) {
    if (input.closest('.tool-options[data-shape]')) return this.changeShape(input)
    const k=input.dataset.field
    let v=input.value
    if (input.type==='number' || input.type==='range') {
      if (v==='' || !Number.isFinite(+v)) return this.refresh()
      v=clamp(+v,+input.min,+input.max)
    }
    if (['x','y','w','h','angle'].includes(k)) this.transformField(k,v)
    else if (k==='fill' || k==='stroke') {
      this.paintTarget=k
      v=v.trim().toLowerCase()
      if (/^([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(v)) v='#'+v
      if (!plainColor(v) || /var\(|[;\\]/.test(v)) {this.notice('Enter a color or none.');this.refresh();return}
      this.setStyle(k,v)
    } else if (k==='stroke-width') this.setStyle(k,v)
    else if (k==='alpha' || k==='opacity') this.setStyle('opacity',v/100)
    else if (this.effectType && Object.hasOwn(effectAttrs,k)) changeEffect(this,this.effectType,{key:k,value:v})
    else if (k==='smooth') input.value=this.smooth=v
  },
  paintPopup(k,anchor) {
    this.paintTarget=k
    const fromPanel=this.$('.inspector').contains(anchor)
    this.renderInspector()
    if (fromPanel) anchor=this.$('.inspector [data-cmd="paint-'+k+'"]')
    const value=this.displayStyle()[k]
    const targets=k==='fill' && this.canEdit()?this.gradientTargets():[]
    const original=readGradient(this.find(refId(value)),this.art,targets[0])
    const pad=document.createElement('div')
    pad.className='pad paint-pad'
    const solid=document.createElement('div')
    solid.innerHTML=`<label class="paint-color">${targets.length?'Color':'Solid '+k}<input type="color" aria-label="Solid color" data-field="${k}"
      value="${original?.nodes[0]?.color || colorOf(value)}"></label>`
    this.renderSwatches(solid,k,value)
    const revealColor=()=>solid.querySelector('.chosen')?.scrollIntoView({block:'nearest'})
    if (!targets.length) {
      pad.append(solid)
      this.popup(pad,anchor)
      return revealColor()
    }
    pad.classList.add('fill-editor')
    const panelId=this.fresh()
    pad.innerHTML=`<div class="fill-modes" role="tablist" aria-label="Fill type">
      <button type="button" role="tab" id="${this.fresh()}" aria-controls="${panelId}">Solid</button>
      <button type="button" role="tab" id="${this.fresh()}" aria-controls="${panelId}">Gradient</button>
    </div><div role="tabpanel" id="${panelId}"></div>`
    const modes=pad.firstElementChild,panel=pad.lastElementChild
    const tabs=[...modes.children]
    // Position once using the taller editor. The tabs stay under the pointer
    // even when the shorter palette opens near the bottom of the window.
    const gradient=gradientEditor(this,targets,value,original)
    panel.append(gradient)
    this.popup(pad,anchor,{beside:true})
    const show=index=>{
      for (const [i,tab] of tabs.entries()) {
        tab.setAttribute('aria-selected',i===index)
        tab.tabIndex=i===index?0:-1
      }
      // Detach the inactive editor so its preview CSS leaves the drawing.
      // Keep the form itself to restore the draft when switching back.
      const content=index===1?gradient:solid
      if (panel.firstChild!==content) panel.replaceChildren(content)
      panel.setAttribute('aria-labelledby',tabs[index].id)
      if (content===solid) revealColor()
      tabs[index].focus({preventScroll:true})
    }
    tabs.forEach((tab,i)=>tab.onclick=()=>show(i))
    modes.onkeydown=e=>{
      if (e.key==='Escape') return
      e.stopPropagation()
      const other=e.target===tabs[0]?1:0
      const index={ArrowLeft:other,ArrowRight:other,Home:0,End:1}[e.key]
      if (index!==undefined) {e.preventDefault();show(index)}
    }
    show(original?1:0)
  },
  settingPopup(type,anchor) {
    let content
    if (type==='grid') {
      const g=this.grid,auto=g.mode==='auto'
      const basis=gridBasis(g,this.scale,this.page)
      content=check('grid.show','Show grid',g.show)+
        settingSelect('grid.mode','Spacing',{auto:'Automatic',fixed:'Fixed'},g.mode)+
        settingSelect('grid.type','Grid type',{square:'Square',rect:'Rectangular',iso:'Isometric'},g.type)+
        (auto?`<p class="hint">${round(basis.step*basis.div,3)}${g.type==='rect'?' × '+round(basis.vertical*basis.div,3):''} px blocks at this zoom</p>`:
          settingsField('grid.size',g.type==='rect'?'Width (px)':'Spacing (px)',g.size,.1,100000,.1)+
          (g.type==='rect'?settingsField('grid.height','Height (px)',g.height,.1,100000,.1):''))+
        settingsField('grid.div','Divisions',g.div,1,32)+
        (g.type==='iso'?settingsField('grid.angle','Angle (°)',g.angle,5,85):'')+
        '<details class="origin"><summary>Grid origin</summary><div class="fields">'+
          settingsField('grid.originX','X',g.originX,-1e6,1e6,.1)+settingsField('grid.originY','Y',g.originY,-1e6,1e6,.1)+'</div></details><hr>'+
        ['major','minor'].map(key=>`<label class="field">${key==='major'?'Grid lines':'Subdivisions'}
          <input type="range" aria-label="${key} opacity" data-setting="grid.${key}Alpha" value="${g[key+'Alpha']}" min="0" max="100">
          <input type="color" aria-label="${key} color" data-setting="grid.${key}" value="${g[key]}"></label>`).join('')+
        '<hr>'+check('snap.grid','Snap to grid when visible',this.snap.grid)
    } else {
      const s=this.snap
      const presets=Object.fromEntries(Object.keys(snapPresets).map(n=>[n,n]))
      content=check('snap.on','Enable snapping',s.on)+settingSelect('snap.preset','Preset',presets,presetName(s))+
        settingsField('snap.tolerance','Screen tolerance (px)',s.tolerance,1,24)+'<hr>'+
        Object.entries({grid:'Visible grid',page:'Page edges and center',guides:'Ruler guides',edges:'Object edges',centers:'Object centers',points:'Nodes and corners',curves:'Along curves',gaps:'Equal spacing',pixel:'Whole pixels'}).map(([key,label])=>check('snap.'+key,label,s[key])).join('')+
        '<p class="hint">Hold Alt while dragging to ignore snapping.</p>'
    }
    this.popup(`<div class="pad"><h3>${type==='grid'?'Grid':'Snapping'}</h3>${content}<div class="actions">${button('reset-'+type,null,'Reset settings','','Reset')}${button('close',null,'Done','class="primary"','Done')}</div></div>`,anchor)
    this.refreshPreset()
  },
  refreshPreset() {
    const options=this.$('[data-setting="snap.preset"]')
    if (!options) return
    const name=presetName(this.snap)
    if (name==='Custom' && !options.querySelector('[value=Custom]')) {
      const option=new Option('Custom','Custom')
      option.disabled=true
      options.add(option)
    }
    options.value=name
  },
  changeSetting(input,live=false) {
    const [kind,k]=input.dataset.setting.split('.')
    let v=input.type==='checkbox'?input.checked:input.value
    if (input.type==='number' || input.type==='range') {
      v=clamp(Number(v),Number(input.min),Number(input.max))
      if (k==='div') v=Math.round(v)
      if (!live) input.value=v
    }
    if (k==='preset') {
      applyPreset(this.snap,v)
      if (v==='Grid only') this.grid.show=true
    } else this[kind][k]=v
    if (kind==='grid' && k!=='show') {
      this.grid.show=true
      if (k==='type' && v==='rect') this.grid.mode='fixed'
      this.$('[data-setting="grid.show"]').checked=true
    }
    this.renderGrid()
    for (const key of ['snap','grid']) this.$(`[data-cmd="${key}"]`).setAttribute('aria-pressed',this.toggled(key))
    this.savePrefs()
    if (['mode','type','preset'].includes(k) || k==='div' && this.grid.mode==='auto') this.settingPopup(kind,this.$(`[data-cmd="${kind}Menu"]`))
    else this.refreshPreset()
  }
}
