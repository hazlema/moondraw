import {svg,esc,round,clamp,defs,localMatrix,corners,pointsBox,nameOf,hidden,list,frameType,frameBase,insideFrame,isShape} from './svg.js'
import {button,icon,tools,palette,alignments} from './shell.js'
import {layerChildren,canContain} from './layers.js'
import {operations,bounds} from './paths.js'
import {readShape,reshape} from './shapes.js'
import {gridBasis,snapPresets,presetName,applyPreset} from './grid.js'

export const numeral=(key,label,value,unit='',step=1,min=-1e6,max=1e6)=>`<label class="number"><span>${esc(label)}</span><input aria-label="${esc(label||key)}" type="number" min="${min}" max="${max}" step="${step}" data-field="${key}" value="${round(value,2)}"><em>${esc(unit)}</em></label>`
export const optionList=(items,value)=>Object.entries(items).map(([key,label])=>`<option value="${esc(key)}" ${key===value?'selected':''}>${esc(label)}</option>`).join('')
const plainColor=value=>typeof value==='string' && (value==='none' || CSS.supports('color',value))
const normColor=value=> {
  if (!value || value==='none') return 'none'
  if (!plainColor(value)) return null
  const c=document.createElement('canvas').getContext('2d')
  c.fillStyle=value
  return c.fillStyle
}
const colorOf=value=>/^#[a-f0-9]{6}$/i.test(normColor(value)) ? normColor(value) : '#9581fb'
const stopColor=el=>el?.getAttribute('stop-color')||'#fff'
const refId=v=>v?.match(/^url\(\s*['"]?#([\w.:-]+)/)?.[1]
const none='linear-gradient(135deg, white 45%,#ea4562 46% 54%,white 55%)'
const check=(key,label,val)=>`<label class="check"><input type="checkbox" data-setting="${key}" ${val?'checked':''}>${esc(label)}</label>`
const settingsField=(key,label,value,min,max,step=1,type='number')=>`<label class="field">${label}<input type="${type}" data-setting="${key}" min="${min}" max="${max}" step="${step}" value="${value}"></label>`
const settingSelect=(key,label,choices,value)=>`<label class="field">${label}<select data-setting="${key}">${optionList(choices,value)}</select></label>`
const countField=(key,label)=>`<div class="shape-count"><span>${label}</span><div class="stepper">
  ${button('shape-less','minus','Decrease '+label.toLowerCase(),'','',14)}
  <input type="number" aria-label="${label}" data-field="${key}" min="3" max="32" step="1">
  ${button('shape-more','plus','Increase '+label.toLowerCase(),'','',14)}</div></div>`
const dimension=(key,label,min=0,max=1e7,unit='px',slider='')=>`<div class="dimension"><span data-compact="${({rx:'Rx',ry:'Ry',inner:'Inner',radius:'Radius'})[key]||label}">${label}</span>${slider}
  <label class="measure"><input type="number" aria-label="${label}" data-field="${key}" min="${min}" max="${max}" step="1"><span>${unit}</span></label></div>`
const shapeControls={
  star:countField('tips','Points')+dimension('inner','Inner radius',1,99,'%','<input type="range" data-field="inner-slider" aria-label="Adjust inner radius" min="1" max="99">'),
  polygon:countField('sides','Sides'),
  rect:dimension('radius','Corner radius',0),
  ellipse:dimension('rx','Radius X')+dimension('ry','Radius Y'),
  circle:dimension('r','Radius'),
  line:dimension('length','Length')+dimension('line-angle','Angle',-360,360,'°')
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
    this.$('.status').innerHTML=`<b>${esc(this.inside?'Draw inside':name[1])}</b>${esc(this.inside?'Draw within the shape. Press Esc to finish.':name[3])}`
  },
  refresh() {
    const focus=this.root.activeElement
    const title=this.$('.title')
    title.querySelector('span').textContent=this.title+'.svg'
    title.classList.toggle('dirty',this.current!==this.saved)
    if (this.options.standalone) document.title=`${this.title}.svg · MoonDraw`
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
    // Sidebar rows and swatches are rebuilt here. If the clicked element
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
    const kind=shape?.type || this.tool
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
    const field=(key,name,value,min,max)=>`<label>${name}<input type="number" data-field="${key}" value="${value}" min="${min}" max="${max}"></label>`
    const el=this.selected()[0]
    const text=el?.localName==='text'?el:null
    const content=({
      pencil:field('smooth','Smoothing',this.smooth,.1,12),
      node:button('corner-node',null,'Make corner','','Corner')+button('smooth-node',null,'Smooth node','','Smooth')+button('delete-node','trash-2','Delete node'),
      text:`<label><select data-field="font-family" aria-label="Font family">${optionList({'sans-serif':'Sans serif',serif:'Serif',monospace:'Monospace',cursive:'Cursive'},text?.getAttribute('font-family')||this.font)}</select></label>`+
        field('font-size','Size',parseFloat(text?.getAttribute('font-size'))||this.fontSize,1,2048)
    })[this.tool] || ''
    wrap.innerHTML=content?content+'<i class="sep"></i>':''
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
      const mask=insideFrame(el)
      const isEdge=mask && frameBase(mask)===el
      const name=nameOf(el)
      rows.push(`<div class="row${this.visible(el)?'':' dim'}${selected?' selected':''}${el.id===this.inside?' target':''}" data-layer="${esc(el.id)}" ${depth?'data-sub':''} style="--depth:${Math.min(depth,7)}" tabindex="0" role="treeitem" aria-selected="${selected}" aria-label="${esc(name)}" draggable="${!locked}">
       ${nodes.length ? button('expand',open?'chevron-down':'chevron-right',open?'Collapse':'Expand','class="arrow"','',14):'<span class="arrow"></span>'}
       <div class="thumb" data-tip="Drop a layer here to use it as a mask">${vb?`<svg viewBox="${vb}" aria-hidden="true"><use href="#${esc(el.id)}"/></svg>`:icon('folder',15)}</div>
       <span class="layer-name">${esc(name)}</span>
       ${frame || isEdge?icon(frame==='mask'||isEdge?'mask':'inside',14):''}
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
    const def=this.find(refId(value))
    if (def) {
      const stops=[...def.querySelectorAll('stop')].map(stopColor).filter(plainColor)
      if (stops.length>1) return 'linear-gradient(130deg,'+stops.join(',')+')'
    }
    return plainColor(value)?value:'#9899a2'
  },
  swatches(target) {
    const current=normColor(this.displayStyle()[target])
    return `<div class="swatches">${palette.map(c=>`<button data-cmd="swatch-${target}" data-color="${c}" aria-label="${c==='none'?'No paint':c}" data-tip="${c==='none'?'No paint':c}" style="background:${this.paintCSS(c)}" class="${current===c?'chosen':''}"></button>`).join('')}</div>`
  },
  renderInspector() {
    const wrap=this.$('.inspector')
    const current=this.displayStyle()
    const el=this.selected()[0]
    if (this.property==='style') {
      const chip=k=>{
        const val=current[k]
        const name=val==='none'?'None':refId(val)?'Gradient':(normColor(val)||val).toUpperCase()
        return `<div class="chip"><button class="swatch" data-cmd="paint-${k}" data-tip="Choose ${k}" aria-label="Choose ${k}" style="background:${this.paintCSS(val)}"></button><input type="text" data-field="${k}" aria-label="${k} value" value="${esc(name)}" spellcheck="false"><button class="more" data-cmd="paint-${k}" aria-label="Edit ${k}">${icon('chevron-down',13)}</button></div>`
      }
      wrap.innerHTML=`<div class="prop"><span>Fill</span>${chip('fill')}${button('swap','arrow-down-up','Swap fill and stroke  X','class="plain"','',15)}</div>
        <div class="prop"><span>Stroke</span>${chip('stroke')}${numeral('stroke-width','',parseFloat(current['stroke-width']),'px',.5,0,500)}</div>
        <div class="prop"><span>Opacity</span><input type="range" data-field="opacity" aria-label="Opacity" min="0" max="100" value="${round(current.opacity*100)}">
          ${numeral('alpha','',current.opacity*100,'%',1,0,100)}</div>
        <div class="subhead">Swatches${button('paint-target','chevron-down','Switch between fill and stroke','',this.paintTarget==='fill'?'Fill':'Stroke',13)}</div>
        ${this.swatches(this.paintTarget)}`
    } else if (this.property==='transform') {
      const b=this.box()
      if (!b) {
        wrap.innerHTML=`<p class="hint">Canvas size</p><div class="line">${round(this.page.w)} × ${round(this.page.h)} px ${button('document','settings-2','Document settings')}</div><p class="hint">Select artwork to position, scale or rotate it.</p>`
        return
      }
      wrap.innerHTML=`<div class="fields">${['x','y','w','h'].map(k=>numeral(k,k.toUpperCase(),b[k],'px')).join('')}${numeral('angle','↻',this.angle(),'°')}
      <div>${button('ratio',this.ratio?'link':'unlink','Lock proportions',`aria-pressed="${this.ratio}"`)}${button('flip-x','flip-horizontal-2','Flip horizontally')}${button('flip-y','flip-vertical-2','Flip vertically')}</div></div>
      <div class="subhead">Align to ${this.selection.length===1?'page':'selection'}</div>
      <div class="line">${alignments.map(([key,name,glyph])=>button('align-'+key,'align-'+glyph,name)).join('')}</div>`
    } else this.renderEffects(wrap,el)
  },
  renderEffects(wrap,el) {
    if (this.selection.length!==1) {
      wrap.innerHTML='<p class="empty">Select one object or group to add an effect.</p>'
      return
    }
    const effect=this.find(refId(el.getAttribute('filter')))
    const type=effect?.getAttribute('data-md-effect') || (effect?'custom':'none')
    const blur=effect?.querySelector('feGaussianBlur,feDropShadow')
    const choices={none:'No effect',shadow:'Drop shadow',glow:'Glow',blur:'Blur'}
    if (type==='custom') choices.custom='Imported effect'
    const prop=(name,key,v,lo,hi)=>`<div class="prop"><span>${name}</span>${numeral(key,'',v,'px',1,lo,hi)}</div>`
    wrap.innerHTML=`<div class="prop"><span>Effect</span><select aria-label="Effect" data-field="effect">${optionList(choices,type)}</select></div>`+
      (blur && type!=='custom' ? prop('Radius','blur',+blur.getAttribute('stdDeviation'),.1,160)+
      (type!=='blur'?`<label class="prop"><span>Color</span><input type="color" data-field="effect-color" value="${colorOf(blur.getAttribute('flood-color'))}">${numeral('effect-alpha','',Number(blur.getAttribute('flood-opacity')||1)*100,'%',1,0,100)}</label>`:'')+
      (type==='shadow'?`<div class="fields">${numeral('effect-x','X',+blur.getAttribute('dx'),'px')}${numeral('effect-y','Y',+blur.getAttribute('dy'),'px')}</div>`:''):'')
  },
  updateEffect(key,v) {
    this.edit('Change effect',()=>{
      this.requireEdit()
      const el=this.selected()[0]
      const old=this.find(refId(el.getAttribute('filter')))
      if (key==='effect' && v==='none') {el.removeAttribute('filter');return}
      const effect=key==='effect'?svg('filter',{'data-md-effect':v,x:'-100%',y:'-100%',width:'300%',height:'300%','color-interpolation-filters':'sRGB'},
        v==='blur'?svg('feGaussianBlur',{stdDeviation:4}):svg('feDropShadow',{
          dx:v==='shadow'?5:0,dy:v==='shadow'?9:0,stdDeviation:v==='shadow'?6:14,'flood-color':v==='glow'?'#ffb347':'#101328','flood-opacity':v==='glow'?1:.58
        })):old.cloneNode(true)
      effect.id=this.fresh()
      if (key!=='effect') {
        const k=({'effect-color':'flood-color','effect-alpha':'flood-opacity','effect-x':'dx','effect-y':'dy',blur:'stdDeviation'})[key]
        effect.firstElementChild.setAttribute(k,key==='effect-alpha'?v/100:v)
      }
      defs(this.art).append(effect)
      el.setAttribute('filter','url(#'+effect.id+')')
      if (old?.hasAttribute('data-md-effect') && !this.art.querySelector(`[filter="url(#${CSS.escape(old.id)})"]`)) old.remove()
    })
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
    else if (k==='blur' || k.startsWith('effect')) this.updateEffect(k,v)
    else if (['font-size','font-family'].includes(k)) {
      this[k==='font-size'?'fontSize':'font']=v
      if (this.selected()[0]?.localName==='text') this.setStyle(k,v)
    } else if (k==='smooth') this.smooth=v
  },
  paintPopup(k,anchor) {
    this.paintTarget=k
    const fromPanel=this.$('.inspector').contains(anchor)
    this.renderInspector()
    if (fromPanel) anchor=this.$('.inspector [data-cmd="paint-'+k+'"]')
    const value=this.displayStyle()[k]
    const stops=this.find(refId(value))?.querySelectorAll('stop')
    const first=stops?stopColor(stops[0]):value
    this.popup(`<div class="pad"><h3>${k==='fill'?'Fill':'Stroke'}</h3>
      <label class="field">Solid color<input type="color" data-field="${k}" value="${colorOf(first)}"></label>
      ${this.swatches(k)}
      ${k==='fill' && this.selection.length?`<hr><h3>Gradient</h3><div class="line"><input type="color" aria-label="Start color" class="color1" value="${colorOf(first)}">
      <input type="color" aria-label="End color" class="color2" value="${stops?colorOf(stopColor(stops[stops.length-1])):'#ffe9b9'}">
      <select aria-label="Direction" class="direction">${optionList({x:'Horizontal',y:'Vertical',r:'Radial'},stops?.[0]?.parentNode.localName==='radialGradient'?'r':stops?.[0]?.parentNode.getAttribute('y2')==='1'?'y':'x')}</select></div>
      <div class="actions">${button('gradient',null,'Apply gradient','class="primary"','Apply gradient')}</div>`:''}</div>`,anchor)
  },
  gradient() {
    const dir=this.$('.direction').value
    this.edit('Apply gradient',()=>{
      this.requireEdit()
      const grad=dir==='r'?svg('radialGradient'):svg('linearGradient',{x2:dir==='x'?1:0,y2:dir==='y'?1:0})
      grad.id=this.fresh()
      for (const i of [0,1]) grad.append(svg('stop',{offset:i,'stop-color':this.$('.color'+(i+1)).value}))
      defs(this.art).append(grad)
      for (const el of this.paintTargets('fill')) {
        el.setAttribute('fill','url(#'+grad.id+')')
      }
    })
    this.closePopup()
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
