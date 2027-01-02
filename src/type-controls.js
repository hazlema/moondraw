import {clamp,esc,round} from './svg.js'
import {icon,spinner} from './shell.js'
import {fixedText,textValue,typeStyle} from './text-layout.js'

const namedFonts=new Map([
  ['sans-serif','Sans serif'],['serif','Serif'],['monospace','Monospace'],
  ['cursive','Cursive'],['fantasy','Fantasy'],['system-ui','System UI'],['DM Sans, sans-serif','DM Sans']
])
const familyName=value=>namedFonts.get(value) || value.match(/^["']([^"']+)["']/)?.[1] || value.split(',')[0].trim()
const tool=(key,glyph,label,caption='')=>
  `<button type="button" data-type="${key}" data-tip="${label}" aria-label="${label}">${icon(glyph,16)}${caption?'<span>'+caption+'</span>':''}</button>`
const field=(key,glyph,title,unit,min,max,step)=>spinner(title,
  `${glyph?icon(glyph,15):''}<input type="number" aria-label="${title}" data-tip="${title}" data-type-field="${key}" min="${min}" max="${max}" step="${step}"><span>${unit}</span>`,'measure')
const styles=`<div class="type-style">${tool('font-weight','bold','Bold')}${tool('font-style','italic','Italic')}${tool('text-decoration','underline','Underline')}</div>`
const align=`<div class="type-align">${tool('start','text-align-start','Align text left')}${tool('middle','text-align-center','Center text')}${tool('end','text-align-end','Align text right')}</div>`
const spacing=`<div class="type-spacing">${field('letter-spacing','letter-spacing','Letter spacing','px',-100,500,.5)}
  ${field('data-md-leading','move-vertical','Line height','%',50,500,5)}</div>`

function updateControls(editor,wrap) {
  const el=editor.textTarget(),s=el?typeStyle(el):editor.typeDefaults
  const family=wrap.querySelector('.font-choice span')
  if (family) family.textContent=familyName(s['font-family'])
  for (const input of wrap.querySelectorAll('[data-type-field]')) {
    const key=input.dataset.typeField
    if (key==='data-md-leading') {
      input.disabled=!!el && fixedText(el)
      for (const arrow of input.closest('.spinner').querySelectorAll('button')) arrow.disabled=input.disabled
    }
    input.value=round(key==='data-md-leading'?s[key]*100:s[key],2)
  }
  const active={
    'font-weight':Number(s['font-weight'])>=600 || s['font-weight']==='bold',
    'font-style':s['font-style']!=='normal','text-decoration':s['text-decoration'].includes('underline')
  }
  for (const b of wrap.querySelectorAll('.type-style button,.type-align button'))
    b.setAttribute('aria-pressed',active[b.dataset.type] ?? s['text-anchor']===b.dataset.type)
}

function bindControls(editor,wrap) {
  wrap.onchange=e=>{
    const input=e.target,key=input.dataset.typeField
    if (!key) return
    if (Number.isFinite(input.valueAsNumber)) {
      const value=clamp(input.valueAsNumber,+input.min,+input.max)
      editor.changeType(key,key==='data-md-leading'?value/100:value)
    }
    updateControls(editor,wrap)
  }
  wrap.onkeydown=e=>{
    if (!e.target.dataset.typeField || !['Enter','Escape'].includes(e.key)) return
    e.preventDefault()
    if (e.key==='Escape') updateControls(editor,wrap)
    e.target.blur()
    if (wrap.classList.contains('type-extra')) editor.closePopup()
    const focus=editor.typing?.input || editor.view
    focus.focus({preventScroll:true})
  }
  wrap.onclick=e=>{
    const button=e.target.closest('[data-type]')
    if (!button) return
    const key=button.dataset.type
    if (editor.anchor===button) return editor.closePopup()
    if (key==='family') return fontMenu(editor,button)
    if (key==='more') {
      const extra=document.createElement('div')
      extra.className='type-extra'
      extra.innerHTML=styles+align+spacing
      bindControls(editor,extra)
      updateControls(editor,extra)
      return editor.popup(extra,button)
    }
    if (key==='done' || key==='cancel') return editor.finishText(key==='done')
    if (['start','middle','end'].includes(key)) editor.changeType('text-anchor',key)
    else editor.toggleType(key)
    updateControls(editor,wrap)
    if (!wrap.classList.contains('type-extra')) editor.typing?.input.focus({preventScroll:true})
  }
}

export function renderTypeControls(editor,wrap) {
  let bar=wrap.querySelector('.type-controls')
  if (!bar) {
    wrap.innerHTML=`<div class="type-controls">
      <button class="font-choice" type="button" data-type="family" aria-label="Font family" aria-haspopup="listbox" data-tip="Font family"><span></span>${icon('chevron-down',13)}</button>
      ${field('font-size','','Font size','px',1,2048,1)}
      ${styles}${align}${spacing}${tool('more','settings-2','More text options')}
      <div class="type-finish">${tool('cancel','x','Cancel text edit')}${tool('done','check','Finish text editing','Done')}</div>
    </div>`
    bar=wrap.firstElementChild
    bindControls(editor,bar)
  }
  bar.querySelector('.type-finish').hidden=!editor.typing
  updateControls(editor,bar)
}

// A typed name is also useful in browsers that do not expose the local font
// list. Accept one family and keep the name safe for standalone SVG import.
function cssFamily(name) {
  if (!name || name.length>150 || /[;{}@\\<>"\x00-\x1f]|\/\*|(?:url|var)\s*\(/i.test(name)) return
  return !name.includes(',') && CSS.supports('font-family',name)?name:'"'+name+'"'
}

function fontMenu(editor,anchor) {
  const el=editor.textTarget(),type=el?typeStyle(el):editor.typeDefaults
  const current=familyName(type['font-family'])
  const menu=document.createElement('div')
  menu.className='font-picker'
  menu.innerHTML=`
    <label class="font-search">${icon('search',15)}<input type="search" role="combobox" aria-label="Search fonts" aria-expanded="true" aria-controls="font-families" placeholder="Find or enter a font name…" autocomplete="off" spellcheck="false"></label>
    <div role="listbox" id="font-families" aria-label="Font families" class="font-list"></div>
    <div class="font-source"><button type="button">${icon('hard-drive',15)}Load installed fonts</button><span role="status"></span></div>`
  editor.popup(menu,anchor)
  const search=menu.querySelector('input'),list=menu.querySelector('.font-list')
  const load=menu.querySelector('.font-source button'),status=menu.querySelector('[role=status]')
  menu.style.maxHeight=Math.min(420,editor.app.getBoundingClientRect().bottom-menu.getBoundingClientRect().top-16)+'px'
  const sample=(editor.typing?.input.value ?? (el?textValue(el):'')).trim().split('\n')[0].slice(0,18) || 'Aa Bb 123'
  let active=null,rule
  // This style belongs to the menu, so hovering never changes the SVG or
  // enters its history. Closing by Escape, click-away or blur drops the rule.
  if (el) {
    const style=document.createElement('style')
    menu.append(style)
    style.sheet.insertRule('.paper > svg #'+CSS.escape(el.id)+'{}')
    rule=style.sheet.cssRules[0].style
  }
  function highlight(row) {
    active?.classList.remove('highlight')
    active=row
    active?.classList.add('highlight')
    if (row) search.setAttribute('aria-activedescendant',row.id)
    else search.removeAttribute('aria-activedescendant')
    if (rule) rule.fontFamily=row?.dataset.family || ''
  }
  function choose(row) {
    if (!row) return
    editor.closePopup()
    editor.changeType('font-family',row.dataset.family)
    editor.typing?.input.focus({preventScroll:true})
  }
  function render() {
    highlight(null)
    const query=search.value.trim(),filter=query.toLowerCase(),seen=new Set()
    const families=new Map(namedFonts)
    families.set(type['font-family'],current)
    for (const name of editor.localFonts || []) {
      const css=cssFamily(name)
      if (css) families.set(css,name)
    }
    const items=[]
    for (const [css,name] of families) {
      const id=name.toLowerCase()
      if (seen.has(id) || !id.includes(filter)) continue
      if (id===filter) items.unshift([css,name])
      else items.push([css,name])
      seen.add(id)
    }
    const custom=cssFamily(query)
    if (custom && !seen.has(filter)) items.push([custom,query,true])
    list.innerHTML=items.map(([css,name,typed],i)=>
      `<button type="button" tabindex="-1" role="option" id="font-option-${i}" aria-label="${esc(name)}" aria-selected="${name===current}" data-family="${esc(css)}">
        ${icon('check',14)}<span>${typed?'Use “'+esc(name)+'”':esc(name)}</span><b></b></button>`).join('')
    for (const row of list.children) {
      const example=row.lastElementChild
      example.style.fontFamily=row.dataset.family
      example.textContent=sample
    }
    if (!list.childElementCount) list.innerHTML='<p class="hint">Enter a font family name.</p>'
    list.scrollTop=0
    if (!query) list.querySelector('[aria-selected=true]')?.scrollIntoView({block:'nearest'})
    if (editor.localFonts?.length) {
      status.textContent=editor.localFonts.length+' installed'
      load.lastChild.textContent='Refresh fonts'
    }
  }
  search.oninput=render
  list.onpointerover=e=>highlight(e.target.closest('[role=option]'))
  list.onpointerleave=()=>highlight(null)
  list.onclick=e=>choose(e.target.closest('[role=option]'))
  menu.onkeydown=e=>{
    e.stopPropagation()
    if (e.isComposing) return
    if (e.key==='Escape') {
      e.preventDefault()
      editor.closePopup()
      const focus=editor.typing?.input || anchor
      focus.focus({preventScroll:true})
    } else if (e.key==='Enter' && e.target===search) {
      e.preventDefault()
      choose(active || list.querySelector('[role=option]'))
    } else if (['ArrowDown','ArrowUp'].includes(e.key) && list.querySelector('[role=option]')) {
      e.preventDefault()
      const row=active || (!search.value && list.querySelector('[aria-selected=true]'))
      highlight(e.key==='ArrowDown'?row?.nextElementSibling || list.firstElementChild:row?.previousElementSibling || list.lastElementChild)
      active?.scrollIntoView({block:'nearest'})
    }
  }
  load.hidden=!window.queryLocalFonts && !editor.options.listFonts
  if (load.hidden) status.textContent='Enter an installed font by name.'
  load.onclick=async()=>{
    load.disabled=true
    status.textContent='Reading fonts…'
    try {
      let names=await editor.options.listFonts?.()
      if (!names?.length && window.queryLocalFonts) names=(await window.queryLocalFonts()).map(f=>f.family)
      if (!names?.length) throw Error()
      editor.localFonts=[...new Set(names.filter(name=>typeof name==='string' && cssFamily(name)))].sort((a,b)=>a.localeCompare(b))
      if (menu.isConnected) render()
    } catch {
      status.textContent='Font list unavailable. Enter a family name above.'
    } finally {
      load.disabled=false
      if (menu.isConnected) search.focus()
    }
  }
  render()
  search.focus({preventScroll:true})
}
