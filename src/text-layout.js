import {attrs,clamp,numbers,rect,round,svg} from './svg.js'

export const defaultType={
  'font-family':'sans-serif','font-size':42,'font-weight':'normal','font-style':'normal',
  'text-decoration':'none','text-anchor':'start','letter-spacing':0,'data-md-leading':1.2
}

export function typeStyle(el) {
  const s=getComputedStyle(el)
  return {
    'font-family':s.fontFamily,'font-size':parseFloat(s.fontSize) || 16,
    'font-weight':s.fontWeight,'font-style':s.fontStyle,
    'text-decoration':s.textDecorationLine,'text-anchor':s.textAnchor,
    'letter-spacing':parseFloat(s.letterSpacing) || 0,
    'data-md-leading':clamp(+el.getAttribute('data-md-leading') || 1.2,.5,5)
  }
}

// Only our own line spans can be regenerated safely. Imported spans may
// carry individual fonts, colors, glyph positions or a link to a curve.
export function fixedText(el) {
  if (el.matches('[rotate],[textLength],[dx],[dy],[dominant-baseline]') ||
      el.x.baseVal.length>1 || el.y.baseVal.length>1 || el.querySelector('textPath')) return true
  return !el.hasAttribute('data-md-leading') && !!el.querySelector('tspan')
}

// Keep the original minimum frame height. If a paragraph grows, the box
// grows with it. Deleting the extra lines lets it shrink again.
export function minimumFrame(el) {
  const value=el.getAttribute('data-md-box')
  if (!value) return
  const dims=numbers(value)
  if (dims.length===4 && dims.every(Number.isFinite) && dims[2]>0 && dims[3]>=0) return rect(...dims)
}

export function textFrame(el) {
  const b=minimumFrame(el)
  if (!b) return
  const style=typeStyle(el)
  const lines=el.querySelectorAll(':scope > tspan').length || 1
  return rect(b.x,b.y,b.w,Math.max(b.h,lines*style['font-size']*style['data-md-leading']))
}

export function setTextFrame(el,b) {
  el.setAttribute('data-md-box',[b.x,b.y,b.w,b.h].map(n=>round(n)).join(' '))
}

// Physical lines are native SVG tspans. Only soft breaks disappear when
// reopening the text for editing. The letters have a single source of truth.
export function textValue(el) {
  let value='',previous
  for (const part of el.childNodes) {
    if (part.nodeType===3) {
      if (!el.childElementCount || part.data.trim()) value+=part.data
    } else if (part.localName==='tspan' || part.localName==='textPath') {
      if (previous) {
        if (previous.hasAttribute('data-md-wrap')) value+=previous.getAttribute('data-md-wrap').replace(/[^ \t]/g,'')
        else if (part.hasAttribute('y') || part.hasAttribute('dy')) value+='\n'
      }
      value+=part.textContent
      previous=part
    }
  }
  return value
}

// Let the same browser typesetter as the inline textarea choose the breaks.
// Search for one boundary per line, never split a ligature or emoji by hand.
function linesFor(probe,value,leading,wrapped) {
  const rows=[]
  let width=0
  for (const paragraph of value.split('\n')) {
    probe.textContent=paragraph
    if (!wrapped) width=Math.max(width,probe.getBoundingClientRect().width)
    let start=0
    if (wrapped && paragraph && probe.offsetHeight>leading*1.5) {
      const range=document.createRange(),node=probe.firstChild
      const y=i=>{
        range.setStart(node,i)
        range.setEnd(node,i+1)
        return range.getBoundingClientRect().top
      }
      const last=y(paragraph.length-1)
      while (start<paragraph.length) {
        const boundary=y(start)+leading/2
        if (last<=boundary) break
        let lo=start+1,hi=paragraph.length-1
        while (lo<hi) {
          const mid=(lo+hi)>>1
          if (y(mid)>boundary) hi=mid
          else lo=mid+1
        }
        // Hanging spaces don't contribute to the alignment of a wrapped line.
        const line=paragraph.slice(start,lo),spaces=line.match(/[ \t]*$/)[0]
        rows.push({text:line.slice(0,line.length-spaces.length),wrap:spaces})
        start=lo
      }
    }
    rows.push({text:paragraph.slice(start)})
  }
  return {rows,width}
}

export function layoutText(editor,el,value=textValue(el),write=true) {
  const type=typeStyle(el),b=minimumFrame(el),size=type['font-size']
  const leading=round(size*type['data-md-leading'])
  const align=type['text-anchor']
  const fraction=align==='middle'?.5:align==='end'?1:0
  const style={
    fontFamily:type['font-family'],fontWeight:type['font-weight'],fontStyle:type['font-style'],
    fontSize:size+'px',letterSpacing:type['letter-spacing']+'px',lineHeight:leading+'px',
    textAlign:align==='middle'?'center':align==='end'?'right':'left',
    whiteSpace:b?'pre-wrap':'pre',overflowWrap:b?'break-word':'normal'
  }
  const probe=editor.$('.type-measure')
  Object.assign(probe.style,style,{width:b?b.w+'px':'max-content'})
  const marker=document.createElement('i')
  probe.replaceChildren(marker)
  const baseline=marker.getBoundingClientRect().top-probe.getBoundingClientRect().top
  const {rows,width}=linesFor(probe,value,leading,!!b)
  probe.replaceChildren()
  const first=el.querySelector(':scope > tspan')
  const x=b?b.x+fraction*b.w:first?.x.baseVal[0]?.value ?? el.x.baseVal[0]?.value ?? 0
  const y=b?b.y+baseline:first?.y.baseVal[0]?.value ?? el.y.baseVal[0]?.value ?? 0
  if (write) {
    attrs(el,{x:round(x),y:round(y),'data-md-leading':type['data-md-leading']})
    el.setAttributeNS('http://www.w3.org/XML/1998/namespace','xml:space','preserve')
    const titles=[...el.children].filter(c=>c.matches('title,desc'))
    if (rows.length===1 && !b) el.replaceChildren(...titles,value)
    else el.replaceChildren(...titles,...rows.map(({text,wrap},i)=>{
      const span=svg('tspan',{x:round(x),y:round(y+i*leading),'data-md-wrap':wrap})
      if (text) span.textContent=text
      return span
    }))
  }
  const w=b?.w || Math.max(width+3,size*1.4)
  return {style,wrapped:!!b,box:rect(x-fraction*w,y-baseline,w,Math.max(b?.h || 0,rows.length*leading))}
}
