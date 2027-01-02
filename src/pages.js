import {artBox,ensureIds,esc,newArt,parseArt,pt,safeName,xml} from './svg.js'
import {icon} from './shell.js'

// A page owns the actual SVG tree and its editing state. Only the active tree
// is mounted, so two drawings can safely use the same fragment IDs.
export function pageState() {
  return {
    art:null,page:null,title:'',epoch:0,current:null,saved:null,savedTitle:'',savedFile:null,
    selection:[],expanded:new Set(),inside:null,focusGroup:null,guides:[],
    tool:'select',nodeSelection:[],builderScope:null,builderMode:'merge',pen:null,penCursor:null,penTargets:null,
    scale:1,pan:pt(0,0),fitted:true,transparent:false,
    undoStack:[],redoStack:[],historyTab:false,property:'style',effectType:null,
    pending:null,waiting:null
  }
}

// Keep the existing single-document SvgEditor API for hosts and tools. Async
// operations keep a reference to their starting page across awaits.
export function bindPageFields(prototype) {
  for (const key of Object.keys(pageState())) {
    Object.defineProperty(prototype,key,{
      get(){return this.activePage[key]},
      set(value){this.activePage[key]=value}
    })
  }
}

function status(page) {
  const name=page.pending?.label?.name || page.waiting?.session?.label?.name || 'Agent'
  if (page.pending) return ['working','hourglass',name+' working']
  if (page.waiting?.error) return ['failed','circle-alert','Retry conversion']
  if (page.waiting?.reply) return ['ready','sparkles','Ready to review · '+name]
  if (page.waiting) return ['manual','clipboard-paste','Waiting for a pasted reply']
  if (page.error) return ['failed','circle-alert','Agent request failed']
  return ['','','']
}

export const pageMethods={
  makePage(art,name,dirty=false) {
    ensureIds(art,()=>this.fresh(art))
    const current=xml(art),title=safeName(name || art.querySelector(':scope > title')?.textContent)
    return {...pageState(),art,page:artBox(art),title,savedTitle:title,epoch:++this.pageSerial,current,saved:dirty?null:current}
  },
  pageDirty(page=this.activePage) {
    return page.current!==page.saved || page.title!==page.savedTitle
  },
  openPage(art,name,{add=false,dirty=false}={}) {
    this.finishText()
    const page=this.makePage(art,name,dirty)
    if (add || !this.pages.length) this.pages.push(page)
    else {
      this.stopAgent(this.activePage)
      this.pages[this.pages.indexOf(this.activePage)]=page
    }
    this.activatePage(page,'load')
  },
  addPage(duplicate=false) {
    let n=this.pages.length+1
    while (this.pages.some(p=>p.title==='Page '+n)) n++
    if (duplicate) this.openPage(this.art.cloneNode(true),this.title+' copy',{add:true,dirty:true})
    else this.openPage(newArt(this.page.w,this.page.h),'Page '+n,{add:true})
    this.view.focus({preventScroll:true})
  },
  activatePage(page,kind='switch') {
    if (!page || page===this.activePage) return
    this.finishText()
    if (this.drag) this.cancelGesture()
    this.closePopup()
    this.hideTip()
    this.$('.toast').hidden=true
    const input=this.$('.ask input'),tree=this.$('.tree')
    this.activePage.prompt=input.value
    this.activePage.scroll=tree.scrollTop
    this.activePage=page
    this.hover=this.rowClick=this.lastSelection=null
    this.hints=[]
    this.$('.coords').textContent=''
    input.value=page.prompt||''
    this.$('.paper').replaceChildren(page.art)
    this.$('.paper').classList.toggle('transparent',this.transparent)
    if (this.fitted) this.fit()
    else this.renderView()
    this.syncAgent()
    this.refresh()
    tree.scrollTop=page.scroll||0
    if (page.error) {
      this.notice(page.error)
      page.error=null
      this.renderPages()
    }
    this.change(kind)
  },
  selectPage(index) {
    const page=this.pages[index]
    if (!page) return
    this.activatePage(page)
    this.view.focus({preventScroll:true})
  },
  closePage(index) {
    const page=this.pages[index]
    if (!page || this.pages.length===1) return
    const close=()=>{
      this.stopAgent(page)
      this.pages.splice(index,1)
      if (page===this.activePage) this.selectPage(Math.min(index,this.pages.length-1))
      else {this.renderPages();this.storeDraft()}
    }
    const warnings=[]
    const prompt=page===this.activePage?this.$('.ask input').value:page.prompt
    if (this.pageDirty(page) || page.pen) warnings.push('Unsaved changes will be lost.')
    if (page.pending) warnings.push('The running request will be canceled.')
    else if (page.waiting) warnings.push('The pending reply will be discarded.')
    else if (prompt?.trim()) warnings.push('Your prompt will be discarded.')
    if (!warnings.length) return close()
    this.modal('Close '+page.title+'?',`<p>${warnings.join(' ')} Other pages will stay open.</p>`,'Close page',close)
  },
  pageMenu(anchor) {
    this.menu([
      ['add-page','Add page','plus'],['duplicate-page','Duplicate page','copy-plus'],
      ['rename','Rename page…','file-pen-line'],['close-page','Close page','x'],null,
      ...this.pages.map((p,i)=>{
        const [,glyph,label]=status(p)
        return ['page-'+i,p.title+(label?' · '+label:''),glyph || (p===this.activePage?'check':'')]
      })
    ],anchor)
  },
  installPages() {
    const strip=this.$('.page-tabs')
    if (!strip) return
    strip.addEventListener('dblclick',e=>{
      if (e.target.closest('.page-tab')) this.renameLayer()
    })
    strip.addEventListener('keydown',e=>{
      const tab=e.target.closest('.page-tab')
      if (!tab) return
      const n=this.pages.length,i=this.pages.indexOf(this.activePage)
      const next={ArrowLeft:(i+n-1)%n,ArrowRight:(i+1)%n,Home:0,End:n-1}[e.key]
      if (next===undefined) return
      e.preventDefault()
      this.activatePage(this.pages[next])
      this.$('.page-tab[aria-selected=true]').focus()
    })
    strip.addEventListener('wheel',e=>{
      if (strip.scrollWidth>strip.clientWidth && Math.abs(e.deltaY)>Math.abs(e.deltaX)) {
        e.preventDefault()
        strip.scrollLeft+=e.deltaY
      }
    },{passive:false})
  },
  revealPage() {
    this.$('.page-item.selected')?.scrollIntoView({block:'nearest',inline:'nearest'})
  },
  renderPages() {
    const strip=this.$('.page-tabs')
    if (!strip || !this.pages.length) return
    if (this.options.standalone) document.title=`${this.title}.svg · MoonDraw`
    let ready=0
    const html=this.pages.map((p,i)=>{
      const active=p===this.activePage,dirty=this.pageDirty(p)
      const [state,glyph,label]=status(p)
      if (!active && (state==='ready' || state==='failed')) ready++
      const title=esc(p.title),description=esc([p.title+'.svg',label,dirty?'Unsaved changes':''].filter(Boolean).join(' · '))
      return `<div class="page-item${active?' selected':''}" role="presentation">
        <button type="button" class="page-tab${dirty?' dirty':''}" role="tab" aria-selected="${active}" tabindex="${active?0:-1}"
          aria-label="${description}" data-tip="${description}" data-cmd="page-${i}" data-state="${state}">
          ${glyph?icon(glyph,15):''}<span>${title}.svg</span>
        </button>
        ${this.pages.length>1?`<button class="page-close" type="button" data-cmd="close-page-${i}" aria-label="Close ${title}" data-tip="Close page">${icon('x',14)}</button>`:''}
      </div>`
    }).join('')
    if (this.tabMarkup===html) return
    this.tabMarkup=html
    const focused=strip.contains(this.root.activeElement) && this.root.activeElement.dataset.cmd
    strip.innerHTML=html
    if (focused) strip.querySelector(`[data-cmd="${focused}"]`)?.focus({preventScroll:true})
    this.revealPage()
    const menu=this.$('[data-cmd=pageMenu]')
    menu.classList.toggle('attention',!!ready)
    menu.dataset.tip=ready?'Pages · '+ready+' updates':'Pages'
  },
  restorePages(draft) {
    const entries=Array.isArray(draft?.pages)?draft.pages:draft?.svg?[draft]:[]
    const pages=[]
    let active
    for (const [i,item] of entries.entries()) {
      try {
        const page=this.makePage(parseArt(item.svg),item.name,item.dirty)
        const {name,id}=item.file || {}
        if (typeof name==='string' && /^[\w-]+$/.test(id)) page.savedFile={name,id}
        pages.push(page)
        if (i===draft.active) active=page
      } catch {}
    }
    if (pages.length) {
      this.pages=pages
      this.activatePage(active || pages[0],'load')
    }
    if (entries.length!==pages.length) this.notice('Some pages could not be recovered.')
    return pages.length>0
  }
}
