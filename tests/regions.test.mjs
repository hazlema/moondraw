import test from 'node:test'
import assert from 'node:assert/strict'
import {compound} from '../src/paths.js'
import {buildRegions} from '../src/regions.js'

const regions=(...items)=>buildRegions(items.map((d,index)=>({index,closed:compound(d),open:compound('')})))

test('a nested hole still has a pickable surround when two anchors almost share the midline',()=>{
  const ring=regions('M0 50L50 0L100 50.00000000000001L50 100Z M25 50L50 75L75 50L50 25Z')
  assert.equal(ring.areas.length,1)
  assert.ok(ring.at({x:10,y:50}))
  assert.equal(ring.at({x:50,y:50}),undefined)
})

test('coincident edges, duplicate outlines and corner contacts do not create extra regions',()=>{
  const a='M0 0h100v100H0Z'
  const map=regions(a,a,'M100 0h100v100H100Z','M200 100h100v100H200Z')
  assert.equal(map.areas.length,3)
  const painted=new Set()
  map.paint(painted,{x:-1,y:50},{x:240,y:50})
  assert.equal(painted.size,2)
  const merged=map.outline(painted)
  assert.equal(merged.children.length,1)
  assert.ok(Math.abs(merged.area-20000)<1e-6)
})

test('a sweep can revisit a region, miss a tangent and preserve a hole in the merged path',()=>{
  const map=regions('M0 0h100v100H0Z M20 20v60h60V20Z','M100 0h100v100H100Z','M120 50l20 40h-40Z')
  const painted=new Set()
  map.paint(painted,{x:180,y:50},{x:10,y:50})
  map.paint(painted,{x:10,y:50},{x:180,y:50})
  assert.equal(painted.size,2)
  const merged=map.outline(painted)
  assert.equal(merged.contains([40,50]),false)
  assert.equal(merged.contains([90,50]),true)
  assert.equal(merged.contains([120,70]),false)
  assert.equal(merged.contains([119,50]),true)
})
