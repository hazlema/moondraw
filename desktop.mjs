// A Tauri child, started with a private stdin pipe. Keep the origin stable
// for draft recovery, but issue a new unguessable URL on every launch.
import {randomUUID} from 'node:crypto'
import {access} from 'node:fs/promises'
import {homedir} from 'node:os'
import {delimiter,dirname,join} from 'node:path'
import {makeServer} from './server.mjs'

const port=process.env.MOONDRAW_DESKTOP_PORT ?? '4322'
const prefix='/'+randomUUID()+'/'
const nativePicker=process.env.MOONDRAW_PICKER
delete process.env.MOONDRAW_PICKER

async function start() {
  if (!/^\d{1,5}$/.test(port) || Number(port)>65535) throw Error('Invalid desktop port.')
  await access(new URL('MoonDraw.html',import.meta.url))
  // File managers don't necessarily inherit the user's interactive PATH.
  const extra=process.platform==='darwin'?['/usr/local/bin','/opt/homebrew/bin']:[]
  process.env.PATH=[dirname(process.execPath),process.env.PATH,join(homedir(),'.local','bin'),...extra]
    .filter(Boolean).join(delimiter)
  const server=makeServer(undefined,{prefix,nativePicker,fetchVersion:fetch})
  function stop() {
    process.stdin.pause()
    server.close()
    server.closeAllConnections()
  }
  server.once('error',error=>{
    process.stdout.write(error.code==='EADDRINUSE'?'IN_USE\n':'FAILED\n')
    process.exitCode=1
  })
  server.listen(Number(port),'127.0.0.1',()=>{
    process.once('SIGTERM',stop)
    process.once('SIGINT',stop)
    process.stdin.once('end',stop).resume()
    process.stdout.write('http://127.0.0.1:'+server.address().port+prefix+'\n')
  })
}
start().catch(error=>{
  console.error('MoonDraw desktop:',error.message)
  process.stdout.write('FAILED\n')
  process.exitCode=1
})
