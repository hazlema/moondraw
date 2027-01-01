import assert from 'node:assert/strict'
import test from 'node:test'
import {makeServer,codexDrawing} from '../server.mjs'
import {openBrowser} from './driver.mjs'
import {once} from 'node:events'
import {mkdtemp,writeFile,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

test('optional loopback service connects only on explicit request, with cancel and selection isolation',{timeout:10000},async t=>{
  const {promise:aborted,resolve:acknowledge}=Promise.withResolvers()
  const {promise:started,resolve:start}=Promise.withResolvers()
  const calls=[]
  const server=makeServer(async ({brief,png},{signal})=>{
    calls.push({brief,png})
    if (brief.includes('Very slow')) {
      start()
      await once(signal,'abort')
      acknowledge()
      return ''
    }
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><g aria-label="Cracked window"><circle cx="60" cy="60" r="59" fill="#d2e5ff"/><path d="M0 60L60 70L30 51L100 18" fill="none" stroke="blue"/></g></svg>'
  },{env:{PATH:'',MOONDRAW_CODEX_BIN:process.execPath,CODEX_HOME:tmpdir()}})
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>{server.closeAllConnections();server.close()})
  const url='http://127.0.0.1:'+server.address().port
  const bad=await fetch(url+'/agent',{method:'POST',body:'{}',headers:{Origin:'http://example.org','Content-Type':'application/json'}})
  assert.equal(bad.status,403)
  const browser=await openBrowser()
  t.after(()=>browser.close())
  const p=await browser.newPage()
  p.setDefaultTimeout(4200)
  await p.goto(url)
  assert.deepEqual(calls,[])
  await p.evaluate(()=>studio.select([studio.find('window')]))
  const field=p.locator('.ask input')
  await field.fill('Shatter this window')
  await field.press('Enter')
  await p.locator('dialog .proof').waitFor()
  assert.equal(calls.length,1)
  assert.match(calls[0].brief,/Cockpit window/)
  assert.doesNotMatch(calls[0].brief,/Side wing|Upper fin|Lunar horizon|hull|atmosphere/)
  assert.equal(calls[0].png,undefined)
  const original=await p.evaluate(()=>studio.current)
  await p.locator('dialog button[type=submit]').click()
  assert.notEqual(await p.evaluate(()=>studio.current),original)
  await p.keyboard.press('Control+z')
  assert.equal(await p.evaluate(()=>studio.current),original)
  await field.fill('Very slow')
  await field.press('Enter')
  await started
  const hourglass=p.locator('.agent-hourglass')
  assert.ok(await hourglass.isVisible())
  assert.equal(await hourglass.evaluate(el=>getComputedStyle(el).pointerEvents),'none')
  assert.equal(await p.evaluate(()=>studio.exportSVG()),original)
  await p.locator('.submit').click()
  await p.waitForFunction(()=>!studio.pending)
  assert.ok(await hourglass.isHidden())
  assert.equal(await p.evaluate(()=>studio.current),original)
  await aborted
  assert.equal(calls.length,2)
})

test('CLI bridge uses an ephemeral directory, passes only PNG and stdin, and removes temporary files',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'moondraw-test-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  const bin=join(dir,'mock-cli')
  await writeFile(bin,`#!/usr/bin/env node
const fs=require('node:fs')
const cwd=process.cwd()
const prompt=fs.readFileSync(0,'utf8')
console.log(JSON.stringify({args:process.argv.slice(2),cwd,prompt,files:fs.readdirSync(cwd)}))`,{mode:0o700})
  const output=JSON.parse(await codexDrawing({brief:'A little owl',png:'data:image/png;base64,iVBORw0KGgo='},{bin}))
  assert.deepEqual(output.files,['selection.png'])
  assert.ok(output.args.includes('read-only'))
  assert.match(output.prompt,/A little owl/)
  assert.doesNotMatch(output.prompt,/base64/)
  await assert.rejects(()=>import('node:fs/promises').then(fs=>fs.stat(output.cwd)),{code:'ENOENT'})
})
