import assert from 'node:assert/strict'
import {once} from 'node:events'
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import test from 'node:test'
import {makeServer} from '../server.mjs'
import {openBrowser} from './driver.mjs'

async function desktop(t,options) {
  const prefix='/private-launch/'
  const server=makeServer(options.draw,{prefix,env:{PATH:''},nativePicker:'unused',...options})
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>{server.closeAllConnections();server.close()})
  const browser=await openBrowser()
  t.after(()=>browser.close())
  const page=await browser.newPage()
  page.setDefaultTimeout(5000)
  const errors=[]
  page.on('pageerror',error=>errors.push(error.message))
  t.after(()=>assert.deepEqual(errors,[]))
  await page.goto('http://127.0.0.1:'+server.address().port+prefix)
  await page.locator('.paper #window').waitFor()
  return page
}

test('the desktop editor uses its private URL for agents, fonts, native saves and repeat saves',async t=>{
  const home=await mkdtemp(join(tmpdir(),'MoonDraw native-'))
  t.after(()=>rm(home,{recursive:true,force:true}))
  const nativePicker=join(home,'save dialog')
  await writeFile(nativePicker,`#!/bin/sh
echo "$3" >> "$HOME/calls"
printf '%s' "$HOME/Test copy.svg"
`,{mode:0o700})
  const requests=[]
  const page=await desktop(t,{nativePicker,env:{HOME:home,PATH:'',MOONDRAW_CODEX_BIN:process.execPath},
    draw:async request=>{
      requests.push(request)
      return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 30 30"><circle cx="15" cy="15" r="15"/></svg>'
    }})
  assert.deepEqual(await page.evaluate(()=>studio.options.listFonts()),[])
  await page.locator('.agent-gear').click()
  const refreshed=page.waitForResponse('**/private-launch/providers')
  await page.getByRole('button',{name:'Refresh installed providers'}).click()
  assert.equal((await refreshed).status(),200)
  await page.keyboard.press('Escape')
  await page.evaluate(()=>studio.select([studio.find('window')]))
  const field=page.locator('.ask input')
  await field.fill('A blue porthole')
  await field.press('Enter')
  await page.locator('dialog .proof').waitFor()
  assert.equal(requests.length,1)
  assert.match(requests[0].brief,/Cockpit window/)
  await page.locator('dialog button[type=submit]').click()
  for (let i=0;i<2;i++) {
    const current=await page.evaluate(async()=>{
      window.showSaveFilePicker=()=>{throw Error('Use the native dialog')}
      studio.move(3,4)
      await studio.save()
      return studio.current
    })
    assert.equal(await readFile(join(home,'Test copy.svg'),'utf8'),current)
    assert.equal(await page.title(),'Test copy.svg · MoonDraw')
  }
  assert.equal(await readFile(join(home,'calls'),'utf8'),'Starling.svg\n')
})

test('desktop checks only on request, separates manual and daily checks, and remembers opting out',async t=>{
  const calls=[]
  const {version}=JSON.parse(await readFile(new URL('../package.json',import.meta.url),'utf8'))
  let release={tag_name:'v'+version}
  const page=await desktop(t,{fetchVersion:async(url,options)=>{
    calls.push([url,Object.keys(options)])
    return Response.json(release)
  }})
  const open=async()=>{
    await page.locator('nav [data-cmd=menu-Help]').click()
    await page.locator('[data-cmd=updates]').click()
  }
  await open()
  const status=page.locator('dialog .update-status'),auto=page.locator('dialog [name=daily]')
  const now=page.getByRole('button',{name:'Check now'})
  assert.equal(await auto.isChecked(),false)
  assert.deepEqual(calls,[])
  await now.click()
  await page.getByText('You’re up to date.').waitFor()
  assert.deepEqual(calls,[['https://api.github.com/repos/hazlema/moondraw/releases/latest',['signal']]])
  release={tag_name:'v0.10.0'}
  await auto.check()
  await page.getByText('MoonDraw v0.10.0 is available.').waitFor()
  assert.deepEqual(calls[1],['https://github.com/hazlema/moondraw/releases/latest/download/moondraw-version.json',['signal']])
  await page.reload()
  await page.locator('nav [data-cmd=menu-Help]').click()
  await page.getByRole('menuitem',{name:'MoonDraw v0.10.0 available'}).click()
  assert.ok(await auto.isChecked())
  assert.equal(calls.length,2)
  await page.evaluate(()=>localStorage.removeItem('moondraw-local.updates.day'))
  const daily=page.waitForResponse('**/updates/daily')
  await page.reload()
  assert.equal((await daily).status(),200)
  await open()
  assert.equal(calls.length,3)
  await auto.uncheck()
  for (release of [{tag_name:'v4.0.0',prerelease:true},{tag_name:'<img onerror=alert()>'}]) {
    const response=page.waitForResponse('**/updates')
    await now.click()
    assert.equal((await response).status(),502)
    await status.getByText(/Couldn’t reach GitHub/).waitFor()
  }
  await page.evaluate(()=>localStorage.removeItem('moondraw-local.updates.day'))
  await page.reload()
  await open()
  assert.equal(await auto.isChecked(),false)
  assert.equal(calls.length,5)
})
