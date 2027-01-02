import assert from 'node:assert/strict'
import test from 'node:test'
import {makeServer,codexDrawing} from '../server.mjs'
import {file,openBrowser} from './driver.mjs'
import {once} from 'node:events'
import {createServer} from 'node:http'
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

async function saveServer(t) {
  const dir=await mkdtemp(join(tmpdir(),'moondraw-save-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  // Replace just the desktop picker. The bridge writes into a temporary folder.
  await writeFile(join(dir,'zenity'),`#!/bin/sh
printf '%s\\n' "$*" >> "$HOME/dialogs"
[ -n "$CHOICE" ] || exit 1
printf '%s\\n' "$CHOICE"
`,{mode:0o700})
  const env={HOME:dir,PATH:dir,DISPLAY:':99'}
  const server=makeServer(undefined,{env})
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>{server.closeAllConnections();server.close()})
  return {dir,env,url:'http://127.0.0.1:'+server.address().port}
}

test('Save SVG uses just one desktop chooser, adopts the written filename and respects cancellation',async t=>{
  const {dir,env,url}=await saveServer(t)
  const browser=await openBrowser()
  t.after(()=>browser.close())
  const p=await browser.newPage()
  p.setDefaultTimeout(3000)
  await p.addInitScript(()=>{window.showSaveFilePicker=undefined})
  const downloads=[]
  p.on('download',file=>downloads.push(file.suggestedFilename()))
  await p.goto(url)
  const svg=await p.evaluate(()=>{studio.select([studio.find('window')]);studio.move(10,5);return studio.current})
  await p.evaluate(async()=>{
    window.showSaveFilePicker=async()=>{throw new DOMException('Denied','NotAllowedError')}
    await studio.save()
    window.showSaveFilePicker=undefined
  })
  await assert.rejects(readFile(join(dir,'dialogs')),{code:'ENOENT'})
  const name='Puppy & squirrel 🐿'
  env.CHOICE=join(dir,name)
  await p.keyboard.press('Control+s')
  assert.ok(await p.locator('dialog').isHidden())
  await p.waitForFunction(()=>!studio.pageDirty())
  assert.equal(await readFile(env.CHOICE+'.svg','utf8'),svg)
  assert.equal(await p.title(),name+'.svg · MoonDraw')
  assert.equal(await p.locator('.page-tab span').innerText(),name+'.svg')
  await p.evaluate(()=>studio.move(3,2))
  env.CHOICE=''
  await p.locator('nav [data-cmd=menu-File]').click()
  const choosing=p.waitForResponse(url+'/save')
  await p.getByRole('menuitem',{name:'Save as…'}).click()
  assert.deepEqual(await (await choosing).json(),{canceled:true})
  assert.equal(await p.title(),name+'.svg · MoonDraw')
  assert.ok(await p.locator('.page-tab.dirty').isVisible())
  assert.ok(await p.locator('dialog').isHidden())
  assert.equal(await readFile(join(dir,name+'.svg'),'utf8'),svg)
  assert.deepEqual(downloads,[])
  const calls=(await readFile(join(dir,'dialogs'),'utf8')).trim().split('\n')
  assert.equal(calls.length,2)
  assert.match(calls[0],/--confirm-overwrite/)
  assert.ok(calls[0].includes('Starling.svg'))
  assert.ok(calls[1].includes(name+'.svg'))
})

test('desktop Save SVG only writes a picker-approved destination and guards extension collisions',async t=>{
  const {dir,env,url}=await saveServer(t)
  const svg='<svg xmlns="http://www.w3.org/2000/svg"><circle r="9"/></svg>'
  const save=(name,origin=url,body=svg)=>fetch(url+'/save',{method:'POST',body,
    headers:{Origin:origin,'Content-Type':'image/svg+xml','X-MoonDraw-Name':encodeURIComponent(name)}})
  const existing=join(dir,'Keep.svg')
  await writeFile(existing,'original')
  assert.equal((await save('Draw','http://example.org')).status,403)
  assert.equal((await save(existing)).status,400)
  assert.equal((await save('Draw',url,'invalid')).status,400)
  await assert.rejects(readFile(join(dir,'dialogs')),{code:'ENOENT'})
  env.CHOICE=join(dir,'Keep')
  assert.equal((await save('Draw')).status,409)
  assert.equal(await readFile(existing,'utf8'),'original')
  env.CHOICE=existing
  const response=await save('Draw')
  assert.equal(response.status,200)
  const {name,id}=await response.json()
  assert.equal(name,'Keep.svg')
  assert.equal(await readFile(existing,'utf8'),svg)
  // A repeat save names the earlier choice. It cannot name a path.
  env.CHOICE=''
  const again=(file,body)=>fetch(url+'/save',{method:'POST',body,headers:{Origin:url,'Content-Type':'image/svg+xml',
    'X-MoonDraw-Name':'Keep','X-MoonDraw-File':file}}).then(r=>r.json())
  const revised=svg.replace('9','12'),secret=join(dir,'secret.svg')
  await writeFile(secret,'private')
  assert.deepEqual(await again(id,revised),{name:'Keep.svg',id})
  assert.equal(await readFile(existing,'utf8'),revised)
  for (const file of [secret,existing,'made-up']) assert.deepEqual(await again(file,svg),{canceled:true})
  assert.equal(await readFile(secret,'utf8'),'private')
  assert.equal(await readFile(existing,'utf8'),revised)
})

test('saving a drawing again writes to the same file without another desktop chooser',async t=>{
  const {dir,env,url}=await saveServer(t)
  const browser=await openBrowser()
  t.after(()=>browser.close())
  const p=await browser.newPage()
  p.setDefaultTimeout(3000)
  await p.addInitScript(()=>{window.showSaveFilePicker=undefined})
  const choosers=async()=>(await readFile(join(dir,'dialogs'),'utf8')).trim().split('\n').length
  const moon=join(dir,'Moon.svg')
  const edit=()=>p.evaluate(()=>{studio.select([studio.find('window')]);studio.move(4,3);return studio.current})
  const save=async()=>{
    await p.locator('.view').focus()
    await p.keyboard.press('Control+s')
    await p.waitForFunction(()=>!studio.pageDirty())
  }
  await p.goto(url)
  env.CHOICE=moon
  await edit()
  await save()
  assert.equal(await choosers(),1)
  // Any further chooser would pick this file instead.
  env.CHOICE=join(dir,'Asked again.svg')
  const second=await edit()
  await save()
  assert.equal(await readFile(moon,'utf8'),second)
  assert.match(await p.locator('.toast').textContent(),/Moon\.svg/)
  // The page comes back after a reload, still knowing its file.
  await p.reload()
  await p.locator('.paper #window').waitFor()
  const third=await edit()
  await save()
  assert.equal(await readFile(moon,'utf8'),third)
  assert.equal(await choosers(),1)
  // A new name or a new page is a different file.
  await p.evaluate(()=>studio.edit('Rename',()=>{studio.title='Crescent'}))
  env.CHOICE=join(dir,'Crescent.svg')
  await save()
  assert.equal(await choosers(),2)
  assert.equal(await readFile(moon,'utf8'),third)
  env.CHOICE=join(dir,'Copy.svg')
  await p.evaluate(()=>studio.addPage(true))
  await save()
  assert.equal(await choosers(),3)
  assert.equal(await p.locator('.page-tab[aria-selected=true] span').innerText(),'Copy.svg')
})

test('local font listing uses PATH, accepts only same-origin requests and falls back when fontconfig is absent',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'moondraw-fonts-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  const bin=join(dir,'fc-list')
  await writeFile(bin,`#!/bin/sh
printf 'Example Mono\\nExample Mono\\nExample Sans\\n'
`,{mode:0o700})
  const server=makeServer(undefined,{env:{PATH:dir}})
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>{server.closeAllConnections();server.close()})
  const url='http://127.0.0.1:'+server.address().port
  const list=origin=>fetch(url+'/fonts',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:'{}'})
  assert.equal((await fetch(url+'/fonts')).status,404)
  assert.equal((await list('http://example.org')).status,403)
  assert.deepEqual(await (await list(url)).json(),{families:['Example Mono','Example Sans']})
  await rm(bin)
  assert.deepEqual(await (await list(url)).json(),{families:[]})
})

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

test('the page cannot contact another site, opened from disk or through the local server',async t=>{
  const listen=async server=>{
    server.listen(0,'127.0.0.1')
    await once(server,'listening')
    t.after(()=>{server.closeAllConnections();server.close()})
    return 'http://127.0.0.1:'+server.address().port
  }
  const requests=[]
  const outside=await listen(createServer((req,res)=>{
    requests.push(req.url)
    res.writeHead(200,{'Access-Control-Allow-Origin':'*'}).end()
  }))
  const local=await listen(makeServer(undefined,{env:{PATH:''}}))
  const browser=await openBrowser()
  t.after(()=>browser.close())
  for (const [from,address] of [['disk',file],['server',local]]) {
    const p=await browser.newPage()
    await p.goto(address)
    await p.locator('.paper > svg').waitFor()
    // Bypass the SVG checks. This is the browser's own limit on the page.
    await p.evaluate(async url=>{
      const shape=studio.art.querySelector('path,rect')
      shape.setAttribute('mask',"image-set('"+url+"/mask' 1x)")
      const image=new Image()
      const settled=new Promise(done=>{image.onload=image.onerror=done})
      image.src=url+'/image'
      await Promise.allSettled([settled,fetch(url+'/fetch')])
    },outside+'/'+from)
    await p.waitForTimeout(300)
  }
  assert.deepEqual(requests,[])
})
