// Shape Builder works on a temporary arrangement of Bézier curves. It is
// independent of the SVG DOM, zoom level and pointer sampling frequency.
import paper from 'paper/dist/paper-core.js'
import {point} from './paths.js'

// Paper closes its Boolean operands. Send each open cutter segment out and
// back along itself so there is no invented straight edge between its tips.
function addCutter(network,path,source) {
  for (const c of path.curves) {
    const piece=new paper.Path([new paper.Segment(c.point1,null,c.handle1),new paper.Segment(c.point2,c.handle2)])
    if (!c.isStraight()) {
      const back=piece.clone()
      back.reverse()
      piece.join(back)
    }
    piece.data.cutter=source
    network.addChild(piece)
  }
}

// Paper 0.17.1 exposes the planar graph used by its Boolean operations.
// Keep the graph-specific code here. Each directed edge has its region on
// the right, a reversed twin at i ^ 1 and a successor around that region.
function arrangement(network) {
  const {faces,halfEdges,curves,epsilon}=paper.PathItem._createGraph(network)
  const regions=[]
  function assign(region,face) {
    for (const i of face.halfEdges) {
      halfEdges[i].region=region
      region.edges.push(i)
    }
  }
  function outline(painted) {
    const result=new paper.CompoundPath(),seen=new Set()
    const inside=i=>painted.has(halfEdges[i].region)
    for (const region of painted) for (const start of region.edges) {
      if (seen.has(start) || inside(start^1)) continue
      const loop=[]
      let i=start
      do {
        seen.add(i)
        loop.push(halfEdges[i].values)
        i=halfEdges[i].next
        // Walk through painted neighbors, omitting shared seams.
        while (inside(i^1)) i=halfEdges[i^1].next
      } while (i!==start)
      const segments=loop.map((v,j)=>{
        const prev=loop.at(j-1)
        return new paper.Segment([v[0],v[1]],[prev[4]-prev[6],prev[5]-prev[7]],[v[2]-v[0],v[3]-v[1]])
      })
      result.addChild(new paper.Path({segments,closed:true}).reduce({simplify:true}))
    }
    return result
  }
  for (const face of faces) {
    if (face.area<=epsilon*epsilon) continue
    const region={edges:[],area:face.area}
    assign(region,face)
    region.shape=outline(new Set([region]))
    regions.push(region)
  }
  // A disconnected outline nested inside another one makes a hole in
  // the smallest enclosing region, even when the two paths never cross.
  regions.sort((a,b)=>a.area-b.area)
  for (const face of faces) {
    if (face!==face.component.outside || face.area>=0) continue
    const v=halfEdges[face.halfEdges[0]].values
    const owner=regions.find(r=>r.area>-face.area && r.shape.contains([v[0],v[1]]) &&
      halfEdges[r.edges[0]].face.component!==face.component)
    if (owner) {
      assign(owner,face)
      owner.shape=outline(new Set([owner]))
    }
  }
  for (const region of regions) {
    region.cutters=new Set()
    for (const i of region.edges) {
      if (halfEdges[i^1].region===region) continue
      const cutter=curves[halfEdges[i].edge.curve].path.data.cutter
      if (cutter!==undefined) region.cutters.add(cutter)
    }
  }
  // Rejoin unpainted neighbors on their original layer. A cut through the
  // middle still yields two independently movable pieces, while an overlap
  // with an untouched third shape retains both layers and their opacity.
  function remainders(original,painted) {
    const left=new Set(original.filter(r=>!painted.has(r))),parts=[]
    for (const first of left) {
      const island=new Set([first])
      for (const region of island) {
        left.delete(region)
        for (const i of region.edges) {
          const neighbor=halfEdges[i^1].region
          if (left.has(neighbor)) island.add(neighbor)
        }
      }
      parts.push(island.size===1?first.shape:outline(island))
    }
    return parts
  }
  return {regions,outline,remainders}
}

// The default interior point can land in a hole when the horizontal
// midline almost coincides with a vertex. Scan between anchor heights.
function interior(shape) {
  const center=shape.interiorPoint
  if (shape.contains(center)) return center
  const b=shape.bounds
  const ys=[b.top,b.bottom,...shape.curves.map(c=>c.point1.y)].sort((a,b)=>a-b)
  let gap=0,y
  for (let i=1;i<ys.length;i++) if (ys[i]-ys[i-1]>gap) {
    gap=ys[i]-ys[i-1]
    y=ys[i]-gap/2
  }
  const line=new paper.Path.Line([b.left-1,y],[b.right+1,y])
  const hits=line.getIntersections(shape)
  for (let i=1;i<hits.length;i++) {
    const p=hits[i-1].point.add(hits[i].point).divide(2)
    if (shape.contains(p)) return p
  }
  throw Error('Could not find the inside of a region. Check for tiny gaps.')
}

export function buildRegions(sources) {
  const network=new paper.CompoundPath()
  for (const source of sources) {
    source.bounds=source.closed.bounds
    for (const path of source.closed.children) network.addChild(path.clone())
    for (const path of source.open.children) addCutter(network,path,source.index)
  }
  const {regions,outline,remainders}=arrangement(network)
  const areas=regions.filter(region=>{
    const p=interior(region.shape)
    region.bounds=region.shape.bounds
    region.owners=sources.filter(source=>source.bounds.contains(p) && source.closed.contains(p))
    // Keep original holes empty. An area enclosed by open linework can
    // also be picked, even if it has no filled shape underneath.
    return region.owners.length || region.cutters.size
  })
  const at=p=>areas.find(region=>region.bounds.contains(p) && region.shape.contains(p))
  function paint(painted,from,to) {
    if (!from) {
      const hit=at(to)
      if (hit) painted.add(hit)
    } else if (from.x!==to.x || from.y!==to.y) {
      // Sample between actual crossings so fast sweeps hit thin regions,
      // in stroke order, without picking a neighbor at a tangent.
      const line=new paper.Path.Line(point(from),point(to))
      const times=line.getIntersections(network).map(hit=>hit.time)
      times.push(1)
      let last=0
      for (const time of times) {
        if (time-last>1e-9) {
          const hit=at(line.firstCurve.getPointAtTime((last+time)/2))
          if (hit) painted.add(hit)
        }
        last=time
      }
    }
  }
  return {areas,at,paint,outline,remainders}
}

export function localData(shape,m) {
  const data=shape.getPathData(new paper.Matrix(m.a,m.b,m.c,m.d,m.e,m.f),8)
  if (!data || /NaN|Infinity/.test(data)) throw Error('Could not trace that region.')
  return data
}
