import {icon} from './shell.js'
import {clamp,refId} from './svg.js'
import {solidColor} from './colors.js'
import {readGradient} from './gradient.js'
import {drawingColors,fileColors} from './palette.js'

const defaults=['#ffffff','#c6c7d2','#797d90','#40465b','#191b29','#000000','#744439','#c78b59','#ffe6b6',
  '#ff765f','#ffad52','#ffdb64','#91da72','#39c7ae','#56cfe7','#528afc','#9581fb','#cb79ef','#f569a0']
const limit=512
const countLabel=n=>n+(n===1?' color':' colors')

// A palette gets one Tab stop, regardless of how many colors were imported.
export function swatchNavigation(grid) {
  grid.addEventListener('focusin',e=>{
    const previous=grid.querySelector('[tabindex="0"]')
    if (previous) previous.tabIndex=-1
    e.target.tabIndex=0
  })
  grid.addEventListener('keydown',e=>{
    if (!['Home','End','ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)) return
    e.preventDefault()
    const buttons=grid.children,index=[...buttons].indexOf(e.target)
    const columns=getComputedStyle(grid).gridTemplateColumns.split(' ').length
    const next={Home:0,End:buttons.length-1,ArrowLeft:index-1,ArrowRight:index+1,
      ArrowUp:index-columns,ArrowDown:index+columns}[e.key]
    buttons[clamp(next,0,buttons.length-1)].focus()
  })
}

// No paint is a tool, not a color. It stays available even in an empty palette.
export function loadPalette(saved) {
  if (!Array.isArray(saved)) return [...defaults]
  const valid=saved.filter(v=>typeof v==='string' && /^#[0-9a-f]{6}$/i.test(v))
  if (saved.length && !valid.length) return [...defaults]
  return [...new Set(valid.map(v=>v.toLowerCase()))].slice(0,limit)
}

function currentColors(editor) {
  const value=editor.displayStyle()[editor.paintTarget]
  const gradient=readGradient(editor.find(refId(value)),editor.art)
  if (gradient) return gradient.nodes.filter(n=>n.opacity>0).map(n=>n.color)
  const color=solidColor(value)
  return color?[color]:[]
}

function append(palette,colors) {
  const fresh=[...new Set(colors)].filter(c=>!palette.includes(c))
  const count=Math.min(fresh.length,limit-palette.length)
  palette.push(...fresh.slice(0,count))
  if (fresh.length>count) return (count?'Added '+countLabel(count)+'. ':'')+'Swatches full ('+limit+').'
  if (count) return 'Added '+countLabel(count)+'.'
  return colors.length?'Already in swatches.':'No colors found.'
}

function save(editor,palette) {
  const added=palette.some(c=>!editor.palette.includes(c))
  editor.palette=palette
  editor.renderInspector()
  if (added) editor.$('.inspector .swatches')?.lastElementChild.scrollIntoView({block:'nearest'})
  if (editor.savePrefs()===false) editor.notice('Swatches are only available for this session. Browser storage is unavailable.')
}

export function addCurrentSwatch(editor) {
  const palette=[...editor.palette]
  editor.notice(append(palette,currentColors(editor)))
  if (palette.length!==editor.palette.length) save(editor,palette)
}

export function editSwatches(editor) {
  let draft=[...editor.palette]
  const initial=currentColors(editor)[0] || '#9581fb'
  editor.modal('Edit swatches',`
    <fieldset class="swatch-editor">
      <div class="line">
        <div class="chip">
          <input type="color" name="picker" aria-label="Swatch color" value="${initial}">
          <input type="text" name="hex" aria-label="Swatch hex color" value="${initial.toUpperCase()}" spellcheck="false" autocomplete="off" maxlength="7" autofocus>
        </div>
        <button type="button" class="secondary" name="add">${icon('plus',15)}Add color</button>
      </div>
      <div class="swatch-sources">
        <button type="button" class="secondary" name="drawing">${icon('scan',16)}From drawing</button>
        <button type="button" class="secondary" name="image">${icon('image',16)}From image…</button>
        <input type="file" name="source" accept="image/*,.svg" hidden>
      </div>
      <div class="swatch-selection">
        <strong class="spacer"></strong>
        <button type="button" name="all">Select all</button>
        <button type="button" name="discard">${icon('trash-2',14)}Remove</button>
      </div>
      <div class="swatches" role="group" aria-label="Select swatches to remove"></div>
      <output role="status"></output>
    </fieldset>`, 'Save swatches',()=>save(editor,draft))
  const dialog=editor.$('dialog'),form=dialog.querySelector('form')
  dialog.addEventListener('close',()=>form.remove(),{once:true})
  const panel=form.querySelector('fieldset'),inputs=form.elements
  const grid=panel.querySelector('.swatches'),status=panel.querySelector('output')
  swatchNavigation(grid)
  const submit=form.querySelector('[type=submit]')
  form.querySelector('.actions').insertAdjacentHTML('afterbegin',
    `<button type="button" name="restore">${icon('rotate-ccw',14)}Restore defaults</button>`)

  function selection() {
    const n=grid.querySelectorAll('[aria-pressed=true]').length
    panel.querySelector('strong').textContent=n?n+' selected':countLabel(draft.length)
    inputs.all.textContent=n && n===draft.length?'Deselect all':'Select all'
    inputs.all.disabled=!draft.length
    inputs.discard.disabled=!n
  }
  function render(message) {
    grid.innerHTML=draft.map((c,i)=>`<button type="button" tabindex="${i?-1:0}" data-color="${c}" title="${c.toUpperCase()}" aria-label="${c}" aria-pressed="false" style="background:${c}">${icon('check',17)}</button>`).join('')
    status.value=message
    selection()
  }
  function add(colors) {
    const before=draft.length
    const message=append(draft,colors)
    if (before===draft.length) {status.value=message;return}
    render(message)
    grid.scrollTop=grid.scrollHeight
  }
  function typedColor() {
    const value=inputs.hex.value.trim()
    if (/^#?([\da-f]{3}|[\da-f]{6})$/i.test(value)) return solidColor('#'+value.replace(/^#/,''))
  }
  inputs.picker.oninput=()=>{inputs.hex.value=inputs.picker.value.toUpperCase()}
  inputs.hex.oninput=()=>{
    const color=typedColor()
    if (color) inputs.picker.value=color
  }
  inputs.hex.onkeydown=e=>{
    if (e.key==='Enter') {e.preventDefault();inputs.add.click()}
  }
  inputs.add.onclick=()=>{
    const color=typedColor()
    if (color) add([color])
    else status.value='Enter a hex color such as #FF765F.'
    inputs.hex.select()
  }
  grid.onclick=e=>{
    const swatch=e.target.closest('button')
    if (!swatch) return
    swatch.setAttribute('aria-pressed',swatch.getAttribute('aria-pressed')!=='true')
    selection()
  }
  inputs.all.onclick=()=>{
    const select=!!grid.querySelector('[aria-pressed=false]')
    for (const b of grid.children) b.setAttribute('aria-pressed',select)
    selection()
  }
  inputs.discard.onclick=()=>{
    const n=draft.length
    draft=draft.filter((c,i)=>grid.children[i].getAttribute('aria-pressed')!=='true')
    render('Removed '+countLabel(n-draft.length)+'.')
  }
  grid.onkeydown=e=>{
    if (e.key!=='Delete' && e.key!=='Backspace') return
    e.preventDefault()
    const i=[...grid.children].indexOf(e.target)
    inputs.discard.click()
    const next=grid.children[i] || grid.lastElementChild || inputs.hex
    next.focus()
  }
  inputs.restore.onclick=()=>{
    draft=[...defaults]
    render('Default swatches restored.')
  }
  async function collect(file) {
    panel.disabled=submit.disabled=inputs.restore.disabled=true
    status.value='Reading colors…'
    try {
      const colors=await (file?fileColors(file):drawingColors(editor.art))
      if (form.isConnected && dialog.open) add(colors)
    } catch (err) {status.value=err.message}
    finally {panel.disabled=submit.disabled=inputs.restore.disabled=false}
  }
  inputs.drawing.onclick=()=>collect()
  inputs.image.onclick=()=>inputs.source.click()
  inputs.source.onchange=()=>{
    const [file]=inputs.source.files
    if (file) collect(file)
    inputs.source.value=''
  }
  render('Select swatches to remove them.')
}
