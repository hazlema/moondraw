export const byte=v=>Math.round(v).toString(16).padStart(2,'0')
export const hex=values=>'#'+values.map(byte).join('')
export const plainColor=value=>typeof value==='string' && (value==='none' || CSS.supports('color',value))
let colorContext

// Reuse one browser color parser for paint fields, gradient stops and swatches.
function parseColor(value,fallback) {
  if (!colorContext) {
    const canvas=document.createElement('canvas')
    canvas.width=canvas.height=1
    colorContext=canvas.getContext('2d')
  }
  colorContext.fillStyle=fallback
  colorContext.fillStyle=value
  return colorContext
}

export function normColor(value) {
  if (!value || value==='none') return 'none'
  return plainColor(value)?parseColor(value,'#000000').fillStyle:null
}

// Keep alpha separate so a fully transparent gradient stop retains its hue.
export function colorParts(value) {
  const ctx=parseColor(value,'#9581fb')
  const color=ctx.fillStyle
  if (color.startsWith('#')) return {color,opacity:1}
  const rgba=color.match(/^rgba?\((.*)\)$/)?.[1].split(',').map(Number)
  if (rgba) return {color:hex(rgba.slice(0,3)),opacity:rgba[3]??1}
  ctx.clearRect(0,0,1,1)
  ctx.fillRect(0,0,1,1)
  const [r,g,b,a]=ctx.getImageData(0,0,1,1).data
  return {color:hex([r,g,b]),opacity:a/255}
}

export function solidColor(value) {
  if (!plainColor(value) || value==='none') return
  const {color,opacity}=colorParts(value)
  if (opacity>0) return color
}
