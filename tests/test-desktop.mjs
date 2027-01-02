// These checks also run inside each extracted release, using its own Node.
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createInterface} from 'node:readline'
import test from 'node:test'
import {fileURLToPath} from 'node:url'

const resources=process.env.MOONDRAW_TEST_RESOURCES || fileURLToPath(new URL('../',import.meta.url))
const entry=join(resources,'desktop.mjs')

async function launch(t,home,port='0',extra={}) {
  // npm global tools can live right beside this Node executable.
  const missing=Object.fromEntries(['CODEX','CLAUDE','GEMINI','OPENCODE','CURSOR'].map(name=>
    ['MOONDRAW_'+name+'_BIN',join(home,'missing-'+name)]))
  const env={HOME:home,USERPROFILE:home,MOONDRAW_DESKTOP_PORT:port,PORT:'4321',
    MOONDRAW_PICKER:join(home,'missing picker'),...missing,...extra}
  if (process.platform==='win32') env.SystemRoot=process.env.SystemRoot
  const child=spawn(process.execPath,[entry],{env,cwd:home,stdio:['pipe','pipe','inherit']})
  const exited=once(child,'exit')
  t.after(async()=>{
    if (child.exitCode===null && child.signalCode===null) child.kill('SIGKILL')
    await exited
  })
  const reader=createInterface({input:child.stdout})
  const [message]=await once(reader,'line',{signal:AbortSignal.timeout(10000)})
  reader.close()
  return {message,exited,async close(){
    child.stdin.end()
    assert.deepEqual(await exited,[0,null])
  }}
}

const post=(url,path,body='{}',origin=url.origin,headers={})=>fetch(new URL(path,url),{
  method:'POST',headers:{'Content-Type':'application/json',Origin:origin,...headers},body
})

test('desktop owns its port, serves only the private editor and stops with its parent',{timeout:30000},async t=>{
  const home=await mkdtemp(join(tmpdir(),'MoonDraw desktop-'))
  try {
    const first=await launch(t,home)
    const url=new URL(first.message)
    assert.equal(url.hostname,'127.0.0.1')
    assert.match(url.pathname,/^\/[a-f0-9-]{36}\/$/)
    const page=await fetch(url)
    assert.equal(page.status,200)
    assert.equal(page.headers.get('referrer-policy'),'strict-origin')
    const html=(await page.text()).split('</head>')[0]
    assert.match(html,/<title>MoonDraw<\/title>/)
    assert.match(html,/id="moondraw-providers" data-save-dialog data-desktop>\[\]<\/script>/)
    assert.ok(!html.includes(home))
    for (const path of ['/','/agent','desktop.mjs','src/svg.js','providers.mjs','../'])
      assert.equal((await fetch(new URL(path,url))).status,404,path)
    for (const path of ['providers','agent','save','fonts','updates','updates/daily']) {
      assert.equal((await post(url,'/'+path)).status,404)
      assert.equal((await post(url,path,'{}','https://example.org')).status,403)
    }
    assert.deepEqual(await (await post(url,'providers')).json(),{providers:[]})
    assert.equal((await post(url,'agent',JSON.stringify({brief:'A test'}))).status,400)
    assert.equal((await post(url,'save','invalid',url.origin,{'Content-Type':'image/svg+xml'})).status,400)
    const conflict=await launch(t,home,url.port)
    assert.equal(conflict.message,'IN_USE')
    assert.deepEqual(await conflict.exited,[1,null])
    await first.close()

    const next=await launch(t,home,url.port,{MOONDRAW_CODEX_BIN:process.execPath})
    const fresh=new URL(next.message)
    assert.equal(fresh.origin,url.origin)
    assert.notEqual(fresh.pathname,url.pathname)
    assert.equal((await fetch(url)).status,404)
    const {providers}=await (await post(fresh,'providers')).json()
    assert.deepEqual(providers.map(p=>p.id),['codex'])
    assert.ok(!('bin' in providers[0]))
    await next.close()
  } finally {await rm(home,{recursive:true,force:true,maxRetries:3})}
})

test('native picker saves the bundled example, reuses the file and forgets access on restart',
  {skip:process.platform==='win32',timeout:20000},async t=>{
    const home=await mkdtemp(join(tmpdir(),'MoonDraw picker-'))
    try {
      const picker=join(home,'Test picker')
      await writeFile(picker,`#!/bin/sh
[ "$1" = "--save-dialog" ] && [ "$2" = "$HOME" ] || exit 2
printf '%s\\n' "$3" >> "$HOME/prompt"
[ -z "$CHOICE" ] || printf '%s' "$CHOICE"
`,{mode:0o700})
      const choice=join(home,'My Starling.svg')
      const first=await launch(t,home,'0',{MOONDRAW_PICKER:picker,CHOICE:choice})
      const url=new URL(first.message)
      const save=async(url,svg,id)=>{
        const response=await post(url,'save',svg,url.origin,{'Content-Type':'image/svg+xml',
          'X-MoonDraw-Name':'Starling',...id && {'X-MoonDraw-File':id}})
        assert.equal(response.status,200)
        return response.json()
      }
      const source=await readFile(join(resources,'examples','Starling.svg'),'utf8')
      const {name,id}=await save(url,source)
      assert.equal(name,'My Starling.svg')
      assert.match(id,/^[a-f0-9-]{36}$/)
      assert.equal(await readFile(choice,'utf8'),source)
      const second=source.replace('</svg>','<circle r="5"/></svg>')
      assert.notEqual(second,source)
      assert.deepEqual(await save(url,second,id),{name,id})
      assert.equal(await readFile(choice,'utf8'),second)
      assert.equal(await readFile(join(home,'prompt'),'utf8'),'Starling.svg\n')
      await first.close()
      const next=await launch(t,home,url.port,{MOONDRAW_PICKER:picker})
      assert.deepEqual(await save(new URL(next.message),source,id),{canceled:true})
      assert.equal(await readFile(choice,'utf8'),second)
      await next.close()
    } finally {await rm(home,{recursive:true,force:true,maxRetries:3})}
  })
