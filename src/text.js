import {attrs,clamp,matrix,pt,round,svg} from './svg.js'
import {fixedText,layoutText,setTextFrame,textValue,typeStyle} from './text-layout.js'

function charAt(el,p) {
  const local=new DOMPoint(p.x,p.y).matrixTransform(el.getScreenCTM().inverse())
  return {local,char:el.getCharNumAtPosition(local)}
}

// Match the glyph under the pointer to a single existing SVG text node.
// Leave surrounding spans, links, accessibility labels and spacing intact.
function runAt(el,p) {
  const hit=el.getRootNode().elementFromPoint(p.x,p.y)
  const scope=el.contains(hit) && hit.matches('tspan,textPath')?hit:el
  const walker=document.createTreeWalker(scope,NodeFilter.SHOW_TEXT)
  let {char}=charAt(scope,p),first
  for (let node=walker.nextNode();node;node=walker.nextNode()) {
    if (node.parentElement.closest('title,desc') || !node.data.trim()) continue
    first ||= node
    if (char<node.length) return node
    char-=node.length
  }
  return first
}

function caretAt({el,input,box},p) {
  const {local,char}=charAt(el,p)
  const spans=el.querySelectorAll(':scope > tspan')
  // A click in the unused part of a box belongs to the nearest line.
  const row=Math.max(0,Math.floor((local.y-box.y)/parseFloat(input.style.lineHeight)))
  let index=char,offset=0
  for (const [i,span] of spans.entries()) {
    const length=span.textContent.length
    if (index<0 && i===row) {
      if (!span.getNumberOfChars() || local.x<span.getStartPositionOfChar(0).x) return offset
      return offset+length
    }
    if (index>=0 && index<length) break
    index-=length
    offset+=length+(span.getAttribute('data-md-wrap')?.length ?? 1)
  }
  if (char<0) return input.value.length
  const left=el.getStartPositionOfChar(char),right=el.getEndPositionOfChar(char)
  const after=Math.abs(local.x-left.x)>Math.abs(local.x-right.x)
  const pos=offset+index
  return after?pos+(input.value.codePointAt(pos)>0xffff?2:1):pos
}

// Keep the native caret in the viewport without letting the browser scroll
// the canvas independently of its rulers. A user pan or zoom takes priority.
function revealCaret(editor,draft) {
  const {input,mirror}=draft
  if (draft!==editor.typing || editor.root.activeElement!==input || input.selectionStart!==input.selectionEnd) return
  const range=document.createRange()
  range.setStart(mirror.firstChild,input.selectionEnd)
  range.collapse(true)
  const r=range.getBoundingClientRect(),v=editor.view.getBoundingClientRect()
  if (!r.height) return
  const margin=editor.rulerSize()+12
  const dx=Math.max(0,v.left+margin-r.left)+Math.min(0,v.right-12-r.right)
  const dy=Math.max(0,v.top+margin-r.top)+Math.min(0,v.bottom-12-r.bottom)
  if (!dx && !dy) return
  if (draft.follow!==editor.pan) draft.startPan={...editor.pan}
  editor.pan=pt(editor.pan.x+dx,editor.pan.y+dy)
  draft.follow=editor.pan
  editor.renderView()
}

export const textMethods={
  textTarget() {
    if (this.typing) return this.typing.el
    if (!['select','text'].includes(this.tool) || this.selection.length!==1) return
    const el=this.find(this.selection[0])
    if (el?.localName==='text' && this.canEdit([el])) return el
  },
  editText(el,{pos,box,click,selectAll=false}) {
    const before=this.snapshot(),created=!el
    if (el) {
      this.requireEdit([el])
      this.select([el],false)
    } else {
      const paint=this.paintAttrs()
      if (paint.fill==='none' && paint.stroke==='none') paint.fill='#191b29'
      const previous=this.textTarget()
      el=svg('text',{...paint,x:round(pos.x),y:round(pos.y),...(previous?typeStyle(previous):this.typeDefaults)})
      if (box) setTextFrame(el,box)
      this.insert(el)
    }
    const run=!created && fixedText(el) && runAt(el,click)
    const input=document.createElement(run?'input':'textarea')
    input.className=run?'text-input text-run':'text-input'
    input.setAttribute('aria-label',run?'Edit text segment':'Edit text')
    input.spellcheck=false
    input.value=run?run.data:textValue(el)
    input.maxLength=Math.max(input.value.length,3000)
    const draft=this.typing={el,before,created,input,original:input.value,run}
    if (!run) {
      // A matching text layer behind the opaque page shows overflow in the
      // workspace only while typing. Never reveal clipped or masked letters.
      const mirror=draft.mirror=document.createElement('div')
      mirror.className='text-overflow'
      mirror.setAttribute('aria-hidden','true')
      if (el.closest('[mask],[clip-path]')) mirror.style.visibility='hidden'
      this.view.prepend(mirror)
      const follow=()=>{
        cancelAnimationFrame(draft.pending)
        draft.pending=requestAnimationFrame(()=>revealCaret(this,draft))
      }
      input.addEventListener('input',follow)
      input.addEventListener('keyup',follow)
    }
    this.view.append(input)
    // Native selection, paste, keyboard editing and composition stay in the
    // textarea. The actual glyphs are drawn by SVG, including masks and paint.
    input.onpointerdown=e=>{
      e.stopPropagation()
      this.closePopup()
      this.hideTip()
    }
    for (const type of ['dblclick','contextmenu']) input.addEventListener(type,e=>e.stopPropagation())
    input.oninput=()=>this.updateText()
    input.onkeydown=e=>{
      e.stopPropagation()
      if (e.isComposing) return
      const mod=e.ctrlKey || e.metaKey,key=e.key.toLowerCase()
      if (key==='escape' || (run || mod) && key==='enter') {
        e.preventDefault()
        this.finishText(key!=='escape')
      } else if (mod && key==='s') {
        e.preventDefault()
        this.run(e.shiftKey?'export':'save')
      } else if (mod && ['b','i','u'].includes(key)) {
        e.preventDefault()
        this.toggleType(({b:'font-weight',i:'font-style',u:'text-decoration'})[key])
      }
    }
    this.hover=null
    this.updateText(created)
    this.refresh()
    input.focus({preventScroll:true})
    if (!created && !run && !selectAll) {
      const index=caretAt(this.typing,click)
      input.setSelectionRange(index,index)
    } else input.select()
  },
  updateText(write=true) {
    const draft=this.typing
    const {el,input}=draft
    if (draft.run) {
      if (write) draft.run.data=input.value
      else this.positionText()
      return
    }
    const {style,wrapped,box}=layoutText(this,el,input.value,write)
    draft.box=box
    input.wrap=wrapped?'soft':'off'
    Object.assign(input.style,style,{width:box.w+'px',height:Math.ceil(box.h)+1+'px'})
    Object.assign(draft.mirror.style,style,{width:box.w+'px'})
    draft.mirror.textContent=input.value+'\u200b'
    input.scrollTop=input.scrollLeft=0
    this.positionText()
    this.renderOverlay()
  },
  positionText() {
    const draft=this.typing
    if (!draft) return
    const {el,input,box}=draft
    if (draft.run) {
      const b=el.getBoundingClientRect(),v=this.view.getBoundingClientRect()
      input.style.left=clamp(b.left-v.left,8,v.width-input.offsetWidth-8)+'px'
      input.style.top=clamp(b.top-v.top-input.offsetHeight-8,8,v.height-input.offsetHeight-8)+'px'
      return
    }
    const origin=this.screen(pt(0,0))
    const m=new DOMMatrix().translate(origin.x,origin.y).scale(this.scale).multiply(matrix(el,this.art)).translate(box.x,box.y)
    draft.mirror.style.transform=input.style.transform=m.toString()
    input.style.outlineWidth=clamp(1/Math.hypot(m.a,m.b),.1,10)+'px'
  },
  finishText(apply=true) {
    const draft=this.typing
    if (!draft) return
    const {input,before,created,el}=draft
    this.closePopup()
    this.typing=null
    if (input===this.root.activeElement || this.root.activeElement?.closest('.type-finish')) this.view.focus({preventScroll:true})
    cancelAnimationFrame(draft.pending)
    draft.mirror?.remove()
    input.remove()
    if (draft.follow===this.pan) {
      this.pan=draft.startPan
      this.renderView()
    }
    if (!apply || !input.value.trim() || !created && input.value===draft.original && !draft.styled) {
      if (this.exportSVG()!==before.svg) this.restore(before)
      else this.refresh()
      return
    }
    this.typeDefaults=typeStyle(el)
    this.commit(created?'Add text':'Edit text',before)
  },
  changeType(key,value) {
    const el=this.textTarget()
    if (!el) {
      this.typeDefaults[key]=value
      this.renderOptions()
      return
    }
    const change=()=>{
      attrs(el,{[key]:value})
      if (this.typing) {
        this.typing.styled=true
        this.updateText()
        this.renderOptions()
      } else if (!fixedText(el) && (el.hasAttribute('data-md-leading') || key==='data-md-leading')) layoutText(this,el)
    }
    if (this.typing) change()
    else {
      this.typeDefaults[key]=value
      this.edit('Format text',change)
    }
  },
  toggleType(key) {
    const el=this.textTarget(),s=el?typeStyle(el):this.typeDefaults
    const next={
      'font-weight':Number(s['font-weight'])>=600 || s['font-weight']==='bold'?'normal':'bold',
      'font-style':s['font-style']==='normal'?'italic':'normal',
      'text-decoration':s['text-decoration'].includes('underline')?'none':'underline'
    }
    this.changeType(key,next[key])
  }
}
