import {defs,refId,references,remap,svg} from './svg.js'

// SVG applies each primitive to the previous result. Use the same order
// regardless of the order in which the checkboxes were turned on.
export const effectNames={shadow:'Drop shadow',glow:'Glow',blur:'Blur'}
export const effectAttrs={'effect-color':'flood-color','effect-alpha':'flood-opacity','effect-x':'dx','effect-y':'dy',blur:'stdDeviation'}
export function effectNumber(part,key) {
  const alpha=key==='effect-alpha'
  return Number(part.getAttribute(effectAttrs[key])??(alpha?1:0))*(alpha?100:1)
}
const defaults={
  shadow:{stdDeviation:6,dx:5,dy:9,'flood-color':'#101328','flood-opacity':.58},
  glow:{stdDeviation:14,dx:0,dy:0,'flood-color':'#ffb347','flood-opacity':1},
  blur:{stdDeviation:4}
}
const types=Object.keys(effectNames)
const tag=type=>type==='blur'?'feGaussianBlur':'feDropShadow'
const off=type=>'data-md-off-'+type
export const hasSavedEffects=el=>types.some(type=>el.hasAttribute(off(type)))

// Older files store a single name. New filters list the names in paint
// order, with any imported primitives kept together before the editable ones.
export function readEffects(editor,el) {
  const value=el.getAttribute('filter')?.trim()
  if (!value || value==='none') return {parts:{}}
  const filter=editor.find(refId(value))
  if (filter?.localName!=='filter') return {parts:{},imported:true}
  const foreign={filter,parts:{},imported:true}
  const names=filter.getAttribute('data-md-effect')?.split(' ')
  if (!names) return foreign
  const imported=names[0]==='imported'
  if (imported) names.shift()
  const start=filter.childElementCount-names.length
  if (start<0 || !imported && start!==0) return foreign
  const parts={}
  for (const [i,type] of names.entries()) {
    const part=filter.children[start+i]
    if (!types.includes(type) || parts[type] || part.localName!==tag(type) || part.id || part.childElementCount)
      return foreign
    parts[type]=part
  }
  return {filter,parts,imported,owned:true}
}

// Unchecked effects have no rendering cost. Keep their settings with the
// individual layer so a toggle, duplicate or SVG round trip can restore them.
function remember(el,type,part) {
  const preset=defaults[type]
  const values=Object.entries(preset).map(([key,v])=>part.getAttribute(key)??v).join(' ')
  if (values!==Object.values(preset).join(' ')) el.setAttribute(off(type),values)
  else el.removeAttribute(off(type))
}

function makePart(type,saved) {
  const attrs={...defaults[type]}
  if (saved) {
    const values=saved.split(' ')
    for (const [i,key] of Object.keys(attrs).entries()) {
      const v=values[i]
      if (key==='flood-color') {
        if (/^#[0-9a-f]{6}$/i.test(v)) attrs[key]=v
      } else if (v && Number.isFinite(+v)) attrs[key]=+v
    }
  }
  return svg(tag(type),attrs)
}

function buildFilter(editor,state,type,change,saved) {
  const {filter,parts,imported}=state
  const result=filter?filter.cloneNode(false):svg('filter',{
    x:'-100%',y:'-100%',width:'300%',height:'300%','color-interpolation-filters':'sRGB'
  })
  if (imported) {
    const prefix=filter.childElementCount-Object.keys(parts).length
    for (let i=0;i<prefix;i++) result.append(filter.children[i].cloneNode(true))
  }
  const names=imported?['imported']:[]
  for (const name of types) {
    let part=parts[name]?.cloneNode(true)
    if (name===type) {
      if (change.enabled===false) continue
      if (change.enabled) part=makePart(type,saved)
      else {
        const value=change.adjust?change.adjust(effectNumber(part,change.key)):change.value
        part.setAttribute(effectAttrs[change.key],change.key==='effect-alpha'?value/100:value)
      }
    }
    if (!part) continue
    result.append(part)
    names.push(name)
  }
  if (!names.length) return null
  if (result.querySelector('[id]')) remap(result,()=>editor.fresh())
  else result.id=editor.fresh()
  result.setAttribute('data-md-effect',names.join(' '))
  defs(editor.art).append(result)
  return 'url(#'+result.id+')'
}

export function changeEffect(editor,type,change) {
  const label=!type?'Clear effects':(change.enabled===undefined?'Edit ':change.enabled?'Enable ':'Disable ')+effectNames[type].toLowerCase()
  return editor.edit(label,()=>{
    const nodes=editor.selected()
    editor.requireEdit(nodes)
    const previous=new Set(),updated=new Map()
    for (const el of nodes) {
      const state=readEffects(editor,el),part=state.parts[type]
      if (state.owned) previous.add(state.filter)
      if (!type) {
        el.removeAttribute('filter')
        for (const name of types) el.removeAttribute(off(name))
        continue
      }
      // Filling in a mixed checkbox must not reset layers already using it.
      if (change.enabled ? part : !part) continue
      if (state.imported && !state.filter) throw Error('Clear the unsupported filter before adding effects.')
      const saved=el.getAttribute(off(type))
      if (change.enabled===false) remember(el,type,part)
      else el.removeAttribute(off(type))
      // Share the new definition only between layers with the same original
      // filter and preset. Never mutate a filter used by another layer.
      const key=(state.filter?.id||'')+' '+(saved||'')
      if (!updated.has(key)) updated.set(key,buildFilter(editor,state,type,change,saved))
      const value=updated.get(key)
      if (value) el.setAttribute('filter',value)
      else el.removeAttribute('filter')
    }
    if (previous.size) {
      const used=references(editor.art)
      for (const old of previous) {
        if (!used.has(old.id) && ![...old.querySelectorAll('[id]')].some(el=>used.has(el.id))) old.remove()
      }
    }
  })
}
