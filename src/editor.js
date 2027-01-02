import css from './studio.css'
import aboutCss from './moontools.css'
import starling from '../examples/Starling.svg'
import {svg,attrs,esc,clamp,frameType,frameBase,nameOf,isShape} from './svg.js'
import {documentMethods} from './document.js'
import {gridMethods,gridDefaults,snapDefaults} from './grid.js'
import {layerMethods} from './layers.js'
import {overlayMethods} from './overlay.js'
import {pointerMethods} from './pointer.js'
import {operations} from './paths.js'
import {tools,menus,shell,shortcuts,button,icon,alignments} from './shell.js'
import {panelMethods} from './panels.js'
import {textMethods} from './text.js'
import {defaultType} from './text-layout.js'
import {loadPalette,addCurrentSwatch,editSwatches} from './swatches.js'
import {fileMethods} from './files.js'
import {placeMethods} from './place.js'
import {agentMethods} from './agent.js'
import {settingsMethods} from './agent-settings.js'
import {desktopUpdates} from './updates.js'
import {bindPageFields,pageMethods,pageState} from './pages.js'

export {localAgent} from './agent.js'
export {starling}
const textField=el=>el && el.matches('textarea,input,select,[contenteditable=true]')
const isMac=/Mac|iPhone|iPad/.test(navigator.platform)

export class SvgEditor {
  // Each selected anchor is a [subpath, segment] pair. Keep the single-node
  // accessor used by point insertion, the toolbar and existing hosts.
  get nodeIndex() { return this.nodeSelection.at(-1) || null }
  set nodeIndex(index) { this.nodeSelection=index?[index]:[] }

  constructor(host,options={}) {
    if (!host) throw Error('Choose a container for MoonDraw.')
    this.options=options
    this.host=host
    this.root=host.shadowRoot || host.attachShadow({mode:'open'})
    this.$=selector=>this.root.querySelector(selector)
    if (!document.fonts.check('13px "DM Sans"') || ![...document.fonts].some(f=>f.family==='DM Sans')) {
      const face=new FontFace('DM Sans','url(data:font/woff2;base64,'+__font+')',{weight:'100 900',display:'swap'})
      document.fonts.add(face)
      face.load().then(()=>{if(this.art && !this.dead)this.renderGrid()}).catch(()=>{})
    }
    this.root.innerHTML='<style>'+css+aboutCss+'</style>'+shell(options.standalone)
    this.app=this.$('.app')
    this.view=this.$('.view')
    this.app.classList.toggle('embedded',!options.standalone)
    this.serial=this.pageSerial=this.loadToken=0
    this.pages=[]
    this.activePage=pageState()
    this.rulers=true
    this.grid={...gridDefaults}
    this.snap={...snapDefaults}
    this.handles=[]
    this.hints=[]
    this.style={fill:'#ff765f',stroke:'none','stroke-width':2,opacity:1}
    this.paintTarget='fill'
    this.palette=loadPalette()
    this.radius=0
    this.smooth=1.8
    this.tips=5
    this.inner=45
    this.sides=6
    this.typeDefaults={...defaultType}
    this.ratio=false
    this.agentMode=options.agent?'connected':'manual'
    this.events=new AbortController()
    const {signal}=this.events
    this.loadPrefs()
    this.loadAgentSettings()
    this.bind()
    this.installPointer()
    this.installLayers()
    this.installFiles()
    this.installPages()
    this.installAgent()
    this.resize=new ResizeObserver(()=>{
      if (!this.art || this.dead) return
      this.revealPage()
      if (this.fitted || !this.view.clientWidth) this.fit()
      else this.renderView()
    })
    this.resize.observe(this.view)
    window.addEventListener('blur',()=>{
      this.space=false
      // Native color pickers and font permission prompts can move focus.
      if (!this.$('.fill-editor,.font-source button:disabled') && this.root.activeElement?.type!=='color') this.closePopup()
    },{signal})
    document.addEventListener('pointerdown',e=>{
      if (!e.composedPath().includes(this.host)) {
        this.closePopup()
        this.finishText()
      }
    },{signal})
    if (options.standalone) {
      window.addEventListener('keydown',e=>{
        if (e.target===document.body || e.target===document.documentElement) this.key(e)
      },{signal})
    }
    window.addEventListener('keyup',e=>{if(e.code==='Space'){this.space=false;this.view.style.cursor=''}},{signal})
    this.ready=this.load(options.svg ?? null,{name:options.name})
  }
  updatePrompt() {
    const nodes=this.selected(),single=nodes.length===1?nodes[0]:null
    const subject=this.$('.subject'), input=this.$('.ask input')
    const busy=this.pending || this.waiting
    subject.hidden=!nodes.length || !!busy
    subject.textContent=single?nameOf(single):nodes.length+' objects'
    input.placeholder=this.pending?.converting?'Converting image to SVG…':
      nodes.length?'Describe a change…':this.view.clientWidth<610?'Describe a drawing…':'Describe a drawing or select something to edit…'
    // Follow the submitted artwork even if the artist selects something else.
    const hourglass=this.$('.agent-hourglass'), target=this.pending?.target
    hourglass.hidden=!target
    if (target) {
      const {r,y}=this.screenBox(target)
      const inset=24, start=this.rulerSize()+inset
      hourglass.style.left=clamp(r+inset,start,this.view.clientWidth-inset)+'px'
      hourglass.style.top=clamp(y-inset,start,this.view.clientHeight-inset)+'px'
    }
  }
  async start() {
    this.started=true
    if (this.options.desktop) this.updates=desktopUpdates(this)
    let draft
    try {draft=JSON.parse(localStorage.getItem(this.options.recovery))} catch {}
    if (this.restorePages(draft)) return
    await this.load(starling,{name:'Starling'})
  }
  destroy() {
    this.dead=true
    this.loadToken++
    this.resize.disconnect()
    this.events.abort()
    for (const page of this.pages) this.stopAgent(page)
    this.clearProof()
    clearTimeout(this.tipTimer)
    clearTimeout(this.toastTimer)
    this.root.replaceChildren()
  }
  loadPrefs() {
    if (!this.options.recovery) return
    try {
      const data=JSON.parse(localStorage.getItem(this.options.recovery+'.prefs'))
      if (!data) return
      const numeric={div:[1,32],size:[.1,100000],height:[.1,100000],angle:[5,85],
        originX:[-1e6,1e6],originY:[-1e6,1e6],majorAlpha:[0,100],minorAlpha:[0,100],tolerance:[1,24]}
      for (const name of ['grid','snap']) for (const key of Object.keys(this[name])) {
        const v=data[name]?.[key]
        if (v==null || typeof v!==typeof this[name][key]) continue
        if (typeof v==='boolean' ||
            numeric[key] && Number.isFinite(v) && v>=numeric[key][0] && v<=numeric[key][1] && (key!=='div' || Number.isInteger(v)) ||
            key==='mode' && ['auto','fixed'].includes(v) || key==='type' && ['square','rect','iso'].includes(v) ||
            ['major','minor'].includes(key) && /^#[\da-f]{6}$/i.test(v)) this[name][key]=v
      }
      if (typeof data.rulers==='boolean') this.rulers=data.rulers
      this.palette=loadPalette(data.palette)
    } catch {}
  }
  savePrefs() {
    if (!this.options.recovery) return
    try {
      const {grid,snap,rulers,palette}=this
      localStorage.setItem(this.options.recovery+'.prefs',JSON.stringify({grid,snap,rulers,palette}))
    } catch {return false}
  }
  notice(message) {
    const toast=this.$('.toast')
    if (!toast) return
    toast.textContent=message
    toast.hidden=false
    clearTimeout(this.toastTimer)
    this.toastTimer=setTimeout(()=>{toast.hidden=true},3100)
  }
  closePopup() {
    const popup=this.$('.popup')
    if (popup.contains(this.root.activeElement)) this.view.focus({preventScroll:true})
    if (this.anchor?.ariaExpanded) this.anchor.ariaExpanded='false'
    popup.hidden=true
    popup.replaceChildren()
    this.anchor=null
  }
  popup(html,anchor,at) {
    const pop=this.$('.popup')
    this.anchor=anchor
    if (typeof html==='string') pop.innerHTML=html
    else pop.replaceChildren(html)
    pop.hidden=false
    const host=this.app.getBoundingClientRect(), ref=anchor?.getBoundingClientRect()
    const w=pop.offsetWidth,h=pop.offsetHeight
    let x=(at?.clientX??ref?.left??host.left)-host.left
    let y=(at?.clientY??ref?.bottom??host.top)-host.top+6
    if (ref && at?.beside) {
      x=ref.left-host.left>host.width/2 ? x-w-8 : ref.right-host.left+8
      y=ref.top-host.top+(ref.height-h)/2
    } else if (ref && y+h>host.height && ref.top-host.top>h) y=ref.top-host.top-h-5
    pop.style.left=clamp(x,6,host.width-w-6)+'px'
    pop.style.top=clamp(y,6,host.height-h-6)+'px'
    this.hideTip()
  }
  menu(items,anchor,point) {
    this.popup('<div class="menu" role="menu" tabindex="-1">'+items.map(row=>{
      if (!row) return '<hr>'
      const [cmd,text,glyph]=row
      const on=this.toggled(cmd)
      const kbd=(shortcuts[cmd]||'').replace('Ctrl',isMac?'⌘':'Ctrl')
      const role=on===undefined?'role="menuitem"':`role="menuitemcheckbox" aria-checked="${on}"`
      return `<button class="item" ${role} tabindex="-1" data-cmd="${cmd}" ${this.disabled(cmd)?'disabled':''}><span class="slot">${on ? icon('check',15) : glyph?icon(glyph,15):''}</span>${esc(text)}<kbd>${esc(kbd)}</kbd></button>`
    }).join('')+'</div>',anchor,point)
    if (anchor) anchor.ariaExpanded='true'
    const first=this.$('.menu .item:not(:disabled)') || this.$('.menu')
    first.focus({preventScroll:true})
  }
  menuKey(e) {
    const menu=e.target.closest('.menu')
    if (!menu) return false
    const items=[...menu.querySelectorAll('.item:not(:disabled)')],i=items.indexOf(e.target),n=items.length
    const next={ArrowDown:(i+1)%n,ArrowUp:(i+n-1)%n,Home:0,End:n-1}[e.key]
    if (next!==undefined) {
      e.preventDefault()
      items[next]?.focus()
      return true
    }
    if (e.key!=='Escape' && e.key!=='Tab') return false
    // Return to the button that opened the menu. Tab then continues from it.
    if (e.key==='Escape') e.preventDefault()
    const {anchor}=this
    this.closePopup()
    anchor?.focus({preventScroll:true})
    return true
  }
  modal(title,content,action,submit,wide=false) {
    this.closePopup()
    const dialog=this.$('dialog')
    this.clearProof()
    this.unfinished=null
    dialog.classList.toggle('wide',wide)
    dialog.innerHTML=`<form><h2>${esc(title)}</h2>${button('close-modal','x','Close','class="close"')}
      ${content}<p class="error" role="alert" hidden></p>
      <div class="actions">${submit?button('cancel-modal',null,'Cancel','','Cancel'):''}<button type="submit" class="primary">${esc(action||'Done')}</button></div></form>`
    dialog.querySelector('form').onsubmit=async e=>{
      e.preventDefault()
      const form=e.currentTarget
      const error=form.querySelector('.error')
      try {
        const result=submit?.(Object.fromEntries(new FormData(form)),form)
        const ok=result?.then?await result:result
        if (ok!==false && dialog.contains(form)) dialog.close()
      } catch (err) {
        error.hidden=false
        error.textContent=err.message
      }
    }
    if (!dialog.open) dialog.showModal()
    const focus=dialog.querySelector('[autofocus]') || dialog.querySelector('input,textarea')
    if (focus) {focus.focus();focus.select?.()}
  }
  hideTip() {clearTimeout(this.tipTimer);this.$('.tip').hidden=true}
  bind() {
    const app=this.app
    app.addEventListener('keydown',e=>{
      if (this.menuKey(e)) return
      if (e.target.matches('.spinner input') && ['ArrowUp','ArrowDown'].includes(e.key)) {
        e.preventDefault()
        this.stepNumber(e.target,e.key==='ArrowUp'?1:-1,true)
      } else this.key(e)
    })
    app.addEventListener('pointerdown',e=>{
      this.hideTip()
      // Keep the caret and any pending number intact until the arrow click.
      if (e.target.closest('.spin-arrows')) e.preventDefault()
      if (e.target.closest('[data-layer]')?.dataset.layer!==this.rowClick?.id) this.rowClick=null
      if (!e.target.closest('.popup') && !this.anchor?.contains(e.target)) this.closePopup()
    })
    app.addEventListener('pointerover',e=>{
      this.hideTip()
      const node=e.target.closest('[data-tip]')
      if (!node || e.pointerType==='touch' || e.buttons || this.$('dialog').open) return
      this.tipTimer=setTimeout(()=>{
        if (!node.isConnected) return
        const tip=this.$('.tip')
        const r=node.getBoundingClientRect(), host=app.getBoundingClientRect()
        tip.textContent=node.dataset.tip.replace('Ctrl',isMac?'⌘':'Ctrl')
        tip.hidden=false
        const x=node.closest('.rail') ? r.right-host.left+8 : r.x-host.x+(r.width-tip.offsetWidth)/2
        const y=node.closest('.rail') ? r.top-host.top+2 : r.bottom-host.top+7
        tip.style.left=clamp(x,5,host.width-tip.offsetWidth-5)+'px'
        tip.style.top=(y+tip.offsetHeight>host.height-5?r.top-host.top-tip.offsetHeight-6:y)+'px'
      },520)
    })
    app.addEventListener('pointerout',()=>this.hideTip())
    app.addEventListener('click',e=>{
      const arrow=e.target.closest('.spin-arrows button')
      if (arrow) return this.stepNumber(arrow.closest('.spinner').querySelector('input'),+arrow.dataset.step)
      const btn=e.target.closest('[data-cmd]')
      const row=e.target.closest('[data-layer]')
      if (this.typing && (row || e.target.closest('[data-time],.ask'))) this.finishText()
      if (btn) {
        if (row) return this.layerToggle(row.dataset.layer,btn.dataset.cmd)
        const cmd=btn.dataset.cmd
        if (btn===this.anchor && !this.$('.popup').hidden) return this.closePopup()
        try {this.run(cmd,btn,e)} catch (err) {this.notice(err.message);console.error(err)}
      } else if (row) {
        const node=this.find(row.dataset.layer)
        if (node && this.canEdit([node])) {
          const multi=e.shiftKey||e.ctrlKey||e.metaKey
          if (!multi && this.rowClick?.id===node.id && e.timeStamp-this.rowClick.time<400) {
            this.rowClick=null
            return this.renameLayer(node)
          }
          this.rowClick=multi?null:{id:node.id,time:e.timeStamp}
          // Choosing an existing shape from Layers makes its controls active,
          // even if a different shape tool was used for the last mark.
          if (!multi && !this.drag && !this.inside && (isShape(node) || frameType(node)) &&
              ['rect','ellipse','line','star','polygon'].includes(this.tool)) this.tool='select'
          this.pick(node,multi)
        }
        else this.notice('Show and unlock this layer to edit it.')
      } else if (e.target.closest('[data-time]')) {
        const delta=+e.target.closest('[data-time]').dataset.time-this.undoStack.length
        for (let i=0;i<Math.abs(delta);i++) this.undo(delta>0)
      }
    })
    app.addEventListener('change',e=>{
      if (e.target.dataset.field) {
        this.applyField(e.target)
        if (e.target.closest('.popup')) this.closePopup()
      }
      if (e.target.dataset.setting) this.changeSetting(e.target)
    })
    app.addEventListener('input',e=>{
      const el=e.target
      if (el.dataset.setting && ['range','color'].includes(el.type)) this.changeSetting(el,true)
      if (el.dataset.field==='inner-slider') this.changeShape(el,true)
      if (el.dataset.field==='opacity') {
        this.$('[data-field=alpha]').value=el.value
        for (const node of this.selected()) node.setAttribute('opacity',el.value/100)
      }
    })
    const div=this.$('.divider')
    div.addEventListener('pointerdown',e=>div.setPointerCapture(e.pointerId))
    div.addEventListener('pointermove',e=>{
      if (!div.hasPointerCapture(e.pointerId)) return
      this.app.style.setProperty('--props-h',clamp(this.$('.side').getBoundingClientRect().bottom-e.clientY,120,this.$('.side').clientHeight-140)+'px')
    })
    this.$('dialog').addEventListener('click',e=>{
      if (e.target===this.$('dialog')) e.target.close()
    })
  }
  key(e) {
    if (e.defaultPrevented || this.$('dialog').open) return
    const k=e.key.toLowerCase(), mod=e.metaKey||e.ctrlKey, shift=e.shiftKey
    const controlUndo=['range','checkbox','color'].includes(e.target.type) && mod && (k==='z' || k==='y')
    if (textField(e.target) && !controlUndo) {
      if (k==='escape' || k==='enter' && !e.target.closest('form')) {
        e.preventDefault()
        this.view.focus()
        if (k==='escape') this.closePopup()
      }
      return
    }
    if (this.drag && k!=='escape') return
    if ((k==='enter' || k===' ') && e.target.closest?.('button')) return
    if (k==='enter' && e.target.dataset?.layer) {e.target.click();return}
    if (k==='escape') {e.preventDefault();this.escape();return}
    if (k===' ' && !mod) {e.preventDefault();this.space=true;this.view.style.cursor='grab';return}
    if (k==='enter' && this.pen) {e.preventDefault();this.finishPen(false);return}
    if (this.pen && ['delete','backspace'].includes(k)) {e.preventDefault();this.pen.pop();this.renderOverlay();return}
    if (['delete','backspace'].includes(k) && this.nodePath()) {e.preventDefault();return this.deleteNode()}
    if (k==='f2') {e.preventDefault();return this.selected()[0]?this.renameLayer(this.selected()[0]):this.run('rename')}
    if (['arrowup','arrowdown','arrowright','arrowleft'].includes(k) && this.selection.length) {
      e.preventDefault()
      const step=shift?10:1
      const dx=step*((k==='arrowright')-(k==='arrowleft')),dy=step*((k==='arrowdown')-(k==='arrowup'))
      if (this.nodePath()) this.nudgeNodes(dx,dy)
      else this.move(dx,dy)
      return
    }
    let cmd
    if (mod) {
      cmd=({z:shift?'redo':'undo',y:'redo',s:shift?'export':'save',o:'open',n:'new',a:'all',d:'duplicate',x:'cut',
        c:shift?'convert':'copy',g:shift?'ungroup':'group',k:shift?'breakapart':e.altKey?'combine':'agent',
        '+':'union','=':'union','-':'difference','*':'intersection','8':'intersection','^':'exclusion','6':'exclusion','/':e.altKey?'cutpath':'division'
      })[k]
    } else {
      cmd=({delete:'delete',backspace:'delete',d:'inside',x:'swap',f:'sidebar',home:'front',end:'back',pageup:'raise',pagedown:'lower',
        '0':'fit','1':'actual','2':'fitselection','+':'zoom-in','=':'zoom-in','-':'zoom-out',"'":'grid','%':'snap','?':'help'})[k]
      if (k==='r' && shift) cmd='rulers'
      if (!cmd && !e.altKey) {
        const tool=Object.keys(tools).find(key=>tools[key][2].toLowerCase()===k)
        if (tool) cmd='tool-'+tool
      }
    }
    if (cmd) {
      e.preventDefault()
      e.stopPropagation()
      this.run(cmd)
    }
  }
  escape() {
    if (!this.$('.popup').hidden) return this.closePopup()
    if (this.typing) return this.finishText(false)
    if (this.drag || this.pen) return this.cancelGesture()
    if (this.tool==='builder') return this.switchTool('select')
    if (this.tool==='node' && this.nodeIndex) {this.nodeIndex=null;return this.refresh()}
    if (this.inside) return this.finishInside()
    else if (this.focusGroup) {
      const group=this.find(this.focusGroup)
      this.focusGroup=null
      this.select([group],false)
    } else if (this.tool!=='select') this.tool='select'
    else this.select([],false)
    this.refresh()
  }
  run(key,trigger,e) {
    const anchor=trigger?.closest('.popup')?this.anchor:trigger
    if (key==='gradient') return this.$('.gradient-editor')?.requestSubmit()
    this.closePopup()
    if (this.typing && !/^(?:swatch-|paint-|palette-|zoom|fit$|actual$|sidebar$|grid$|snap$|rulers$|close$)/.test(key))
      this.finishText()
    if (key.startsWith('menu-')) {
      const name=key.slice(5)
      const compact=trigger.classList.contains('brand') && this.host.clientWidth<805
      // A host app decides where its drawings are saved.
      const items=menus[name].filter(item=>this.options.standalone || item?.[0]!=='save-as')
      if (name==='Help' && this.updates) items.push(['updates',this.updates.label(),'refresh-cw'])
      return this.menu(compact?[...Object.keys(menus).filter(k=>k!=='File').map(k=>['menu-'+k,k+'…','chevron-right']),null,...items]:items,anchor)
    }
    if (key.startsWith('tool-')) return this.switchTool(key.slice(5))
    if (key.startsWith('page-')) return this.selectPage(+key.slice(5))
    if (key.startsWith('close-page-')) return this.closePage(+key.slice(11))
    if (key.startsWith('tab-')) {this.property=key.slice(4);this.refresh();return}
    if (key.startsWith('align-')) return this.align(key.slice(6))
    if (key.startsWith('swatch-')) {
      if (e?.detail) this.view.focus({preventScroll:true})
      return this.setStyle(key.slice(7),trigger.dataset.color)
    }
    if (key.startsWith('paint-')) {
      if (key==='paint-target') {
        this.paintTarget=this.paintTarget==='fill'?'stroke':'fill'
        return this.renderInspector()
      }
      return this.paintPopup(key.slice(6),anchor)
    }
    if (key in operations) return this.boolean(key)
    switch (key) {
      case 'close': break
      case 'cancel-modal': this.unfinished=null;this.$('dialog').close();break
      case 'close-modal': this.$('dialog').close();break
      case 'palette-add':addCurrentSwatch(this);break
      case 'palette-edit':editSwatches(this);break
      case 'escape': this.escape();break
      case 'add-page':this.addPage();break
      case 'duplicate-page':this.addPage(true);break
      case 'close-page':this.closePage(this.pages.indexOf(this.activePage));break
      case 'pageMenu':this.pageMenu(anchor);break
      case 'new': case 'document': this.documentDialog(key==='new');break
      case 'open': this.$('.open-file').click();break
      case 'place': this.$('.place-file').click();break
      case 'sample': this.openDrawing(starling,{name:'Starling'});break
      case 'save': this.save();break
      case 'save-as': this.save(true);break
      case 'export': this.exportDialog();break
      case 'rename': this.renameLayer();break
      case 'undo': case 'redo': this.undo(key==='redo');break
      case 'all':this.selectAll();break
      case 'none':
        if (this.nodePath()) {this.nodeIndex=null;this.refresh()}
        else this.select([])
        break
      case 'copy':case 'cut': this.copy(key==='cut');break
      case 'paste':this.pasteFromMenu();break
      case 'duplicate':this.duplicate();break
      case 'delete':this.remove();break
      case 'delete-node':this.deleteNode();break
      case 'front':case 'back':case 'raise':case 'lower':this.reorder(key);break
      case 'group':this.group();break
      case 'ungroup':this.ungroup();break
      case 'new-group':
        if (this.selection.length) this.group()
        else {this.add(svg('g',{'aria-label':'Group'}),'New group');this.focusGroup=this.selection[0];this.refresh()}
        break
      case 'clip':this.applyClip();break
      case 'mask':this.applyMask();break
      case 'release':this.release();break
      case 'inside':this.toggleInside();break
      case 'maskMenu':this.menu(menus.Object.slice(3,7),anchor);break
      case 'alignMenu':this.menu(alignments.map(([k,n,g])=>['align-'+k,n,'align-'+g]),anchor);break
      case 'flip-x':case 'flip-y':this.flip(key.at(-1));break
      case 'ratio':this.ratio=!this.ratio;this.renderInspector();break
      case 'swap': {
        const {fill,stroke}=this.displayStyle()
        if (!this.selection.length) {Object.assign(this.style,{fill:stroke,stroke:fill});this.refresh()}
        else this.edit('Swap fill and stroke',()=>{
          this.requireEdit()
          for (const el of this.selected()) {
            const old=this.displayStyle(el)
            attrs(frameType(el)==='clip'?frameBase(el):el,{stroke:old.fill,fill:old.stroke})
          }
        })
        break
      }
      case 'corner-node':case 'smooth-node':this.adjustNode(key==='smooth-node');break
      case 'builder-merge':case 'builder-remove':
        this.builderMode=key.slice(8)
        this.refresh()
        break
      case 'builder-done':this.switchTool('select');break
      case 'shape-less':case 'shape-more': {
        const input=this.$('.stepper input')
        input.stepUp(key==='shape-more'?1:-1)
        this.changeShape(input)
        break
      }
      case 'grid':case 'snap':
        if (key==='grid') this.grid.show=!this.grid.show
        else this.snap.on=!this.snap.on
        this.savePrefs();this.refresh();this.renderGrid();break
      case 'reset-grid':case 'reset-snap':
        if (key==='reset-grid') this.grid={...gridDefaults,show:true}
        else this.snap={...snapDefaults}
        this.savePrefs();this.refresh();this.renderGrid();this.settingPopup(key.slice(6),anchor);break
      case 'snapMenu':case 'gridMenu':this.settingPopup(key.slice(0,4),anchor);break
      case 'zoomMenu':this.menu([['fit','Fit drawing'],['actual','Actual size'],['fitselection','Fit selection'],null,...[25,50,100,150,200,400].map(n=>['zoom'+n,n+'%'])],anchor);break
      case 'zoom-in':case 'zoom-out':this.zoom(key==='zoom-in'?1.25:.8);break
      case 'actual':this.zoom(1/this.scale);break
      case 'fit':this.fit();break
      case 'fitselection':if (this.selection.length) this.fit(this.box());break
      case 'rulers':this.rulers=!this.rulers;this.savePrefs();this.renderGrid();break
      case 'clearGuides':this.guides=[];this.renderGrid();break
      case 'transparent':this.transparent=!this.transparent;this.$('.paper').classList.toggle('transparent',this.transparent);break
      case 'sidebar':
        if (this.$('.side').contains(this.root.activeElement)) this.view.focus({preventScroll:true})
        this.app.classList.toggle(this.host.clientWidth<=810?'show-side':'panels-off');break
      case 'layers':case 'history':this.historyTab=key==='history';this.refresh();break
      case 'context':this.menu([['agent','Ask agent','sparkles'],['inside','Draw inside','inside'],['release','Release mask','unlink'],null,
        ['copy','Copy','copy'],['paste','Paste','clipboard-paste'],['duplicate','Duplicate','copy-plus'],['delete','Delete','trash-2'],null,
        ['group','Group','group'],['ungroup','Ungroup','ungroup'],['front','Bring to front','bring-to-front'],['back','Send to back','send-to-back'],['menu-Path','Path operations…','chevron-right']],null,e);break
      case 'review':this.resumeRequest();break
      case 'discard-request':this.stopAgent();this.notice('Request discarded.');break
      case 'agent':this.$('.ask input').focus();break
      case 'agentMenu':this.agentMenu(anchor);break
      case 'agent-settings':this.agentSettings();break
      case 'manual':case 'connected':this.setAgentMode(key);break
      case 'updates':this.updates?.open();break
      case 'help':case 'about':case 'guide':this.help(key);break
      default:if (/^zoom\d+$/.test(key)) this.zoom(+key.slice(4)/100/this.scale)
    }
  }
}
bindPageFields(SvgEditor.prototype)
Object.assign(SvgEditor.prototype,documentMethods,gridMethods,layerMethods,overlayMethods,pointerMethods,panelMethods,textMethods,fileMethods,placeMethods,agentMethods,pageMethods,settingsMethods)
