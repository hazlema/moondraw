import {inOrder,inherited,isShape,matrix} from './svg.js'
import {asData,asPath,baked,compound} from './paths.js'
import {buildRegions,localData} from './regions.js'

function builderSource(el,index,root) {
  const inverse=matrix(el,root).inverse()
  if (!Number.isFinite(inverse.a)) throw Error('Choose shapes with a nonzero scale.')
  const closed=baked(el,root),open=compound('')
  const filled=inherited(el,'fill','black')!=='none'
  for (const path of [...closed.children]) {
    if (path.closed || !path.curves.length) continue
    if (path.firstSegment.point.equals(path.lastSegment.point)) path.closePath()
    else if (!filled || path.curves.length===1 && path.firstCurve.isStraight())
      open.addChild(path)
    else path.closed=true // SVG fills implicitly close open contours.
  }
  return {el,index,inverse,closed,open,filled,regions:[]}
}

// Only the SVG IDs survive page changes and undo. The curve graph is a
// read-only cache for the active document and the current working set.
export function prepareBuilder(editor) {
  if (editor.tool!=='builder') {
    editor.builder=editor.builderScope=null
    return
  }
  const ids=editor.builderScope || editor.selection
  const {art,current,builder}=editor
  if (builder?.ids===ids && builder.art===art && builder.current===current) return
  const work=editor.builder={ids,art,current}
  if (!ids.length) {
    work.hint='Drag a box around shapes, or click and Shift-click to select them.'
    return
  }
  try {
    const els=ids.map(id=>editor.find(id))
    if (!els.every(isShape)) throw Error('Select shapes or paths. Enter a group to choose its parts.')
    editor.common(els)
    if (els.some(el=>el.hasAttribute('clip-path') || el.hasAttribute('mask')))
      throw Error('Release clipping or masking on the selected shapes first.')
    const sources=inOrder(els).map((el,i)=>builderSource(el,i,art))
    const map=buildRegions(sources)
    if (!map.areas.length) throw Error('Select paths that enclose an area. Shift-click to add shapes.')
    for (const region of map.areas) {
      for (const owner of region.owners) owner.regions.push(region)
      region.style=region.owners.findLast(s=>s.filled) || region.owners.at(-1) || sources[Math.max(...region.cutters)]
      region.data=asData(region.shape)
    }
    Object.assign(work,{map,sources,edges:map.areas.map(r=>r.data).join(''),pattern:editor.fresh()})
  } catch (err) {
    work.hint=err.message
  }
}

export function paintRegions(d,points) {
  const {map,painted}=d
  const count=painted.size
  for (const p of points) {
    map.paint(painted,d.last,p)
    d.last=p
  }
  if (count===painted.size) return false
  d.outline=map.outline(painted)
  d.data=asData(d.outline)
  return true
}

// Partition only the overlapping shapes involved in this stroke. Separate
// selections keep their native SVG geometry, layer positions and metadata.
function replacements(editor,work,d) {
  const affected=new Set(),cutters=new Set()
  for (const region of d.painted) {
    for (const source of region.owners) affected.add(source)
    for (const index of region.cutters) cutters.add(work.sources[index])
  }
  const parts=new Map()
  for (const source of [...affected,...cutters]) parts.set(source,[])
  const first=d.painted.values().next().value
  let result
  if (!d.remove) {
    const source=first.style
    result=asPath(source.el,localData(d.outline,source.inverse))
    if (!first.owners.length) result.setAttribute('fill',editor.style.fill)
    parts.get(source).push(result)
  }
  for (const [source,pieces] of parts) {
    const {el,closed,open,inverse}=source
    if (affected.has(source)) {
      for (const rest of work.map.remainders(source.regions,d.painted))
        pieces.push(asPath(el,localData(rest,inverse)))
    } else if (closed.children.length) pieces.push(asPath(el,localData(closed,inverse)))
    if (open.children.length) {
      const rest=cutters.has(source)?open.subtract(d.outline,{trace:false,insert:false}):open
      // A cutter ending exactly on the seam can leave an empty subpath.
      for (const path of [...rest.children || []]) if (!path.curves.length) path.remove()
      if (rest.length>1e-7) pieces.push(asPath(el,localData(rest,inverse)))
    }
    for (const [i,piece] of pieces.entries()) if (i) {
      piece.id=editor.fresh()
      piece.removeAttribute('data-mooncut-id')
      piece.setAttribute('aria-label','Region '+(i+1))
    }
  }
  return {parts,result}
}

export function finishBuilder(editor,d) {
  const work=editor.builder
  if (!d.painted.size || work?.map!==d.map) return editor.renderOverlay()
  const first=d.painted.values().next().value
  const single=d.painted.size===1
  const label=d.remove?'Remove regions':single?'Isolate region':'Merge regions'
  const changed=editor.edit(label,()=>{
    editor.common(work.sources.map(s=>s.el))
    let result,scope
    if (!d.remove && single && first.owners.length===1 && first.style.regions.length===1 && !first.cutters.size) {
      // A standalone shape is already separate. Just select it for styling.
      result=first.style.el
      scope=work.ids
    } else {
      const change=replacements(editor,work,d)
      result=change.result
      const remaining=[]
      for (const source of work.sources) {
        const pieces=change.parts.get(source)
        if (pieces) source.el.replaceWith(...pieces)
        remaining.push(...(pieces || [source.el]))
      }
      if (!result) {
        editor.select(remaining,false)
        if (!remaining.length) editor.tidy()
        return
      }
      scope=remaining.map(el=>el.id)
    }
    // Only the new piece receives color and transform edits. Keep the other
    // regions available for another stroke until the artist changes selection.
    editor.select([result],false)
    editor.builderScope=scope
  })
  if (!changed) editor.renderOverlay()
}
