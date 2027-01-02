// The desktop bridge checks GitHub. The editor's network policy stays local.
const releases='https://github.com/hazlema/moondraw/releases/latest'
const valid=tag=>typeof tag==='string' && /^v\d{1,9}\.\d{1,9}\.\d{1,9}$/.test(tag)
const version=__version.split('.').map(Number)
function newer(tag) {
  if (valid(tag)) for (const [i,n] of tag.slice(1).split('.').map(Number).entries()) {
    if (n!==version[i]) return n>version[i]
  }
  return false
}

export function desktopUpdates(editor) {
  const key=editor.options.recovery+'.updates.'
  function read(name) {
    try {return localStorage.getItem(key+name)} catch {return null}
  }
  let latest=read('latest'),busy=false,failed=false
  if (!newer(latest)) latest=null
  const label=()=>newer(latest)?'MoonDraw '+latest+' available':'Check for updates…'
  function render() {
    const status=editor.$('dialog .update-status')
    if (!status) return
    status.textContent=busy?'Checking GitHub…':failed?'Couldn’t reach GitHub. Try again later.':
      newer(latest)?'MoonDraw '+latest+' is available.':latest?'You’re up to date.':'Check GitHub for a newer release.'
    editor.$('dialog .check-now').disabled=busy
    editor.$('dialog [name=daily]').disabled=busy
  }
  async function check(daily) {
    if (busy) return
    busy=true
    failed=false
    render()
    try {
      const response=await fetch(daily?'updates/daily':'updates',{method:'POST',redirect:'error',
        headers:{'Content-Type':'application/json'},body:'{}',signal:editor.events.signal})
      const data=await response.json()
      if (!response.ok || !valid(data.tag_name)) throw Error()
      latest=data.tag_name
      try {localStorage.setItem(key+'latest',latest)} catch {}
      if (daily && newer(latest) && !editor.$('dialog').open)
        editor.notice('MoonDraw '+latest+' is available. Open Help for the release link.')
    } catch {failed=true}
    finally {busy=false;render()}
  }
  function daily() {
    if (read('auto')!=='true') return
    const today=new Date().toISOString().slice(0,10)
    if (read('day')===today) return
    // Reserve the day first so offline launches don't retry on every restart.
    try {localStorage.setItem(key+'day',today)} catch {return}
    check(true)
  }
  function open() {
    editor.modal('MoonDraw v'+__version,`<p class="update-status" role="status"></p>
      <div class="line release-link"><input type="text" readonly aria-label="Latest release" value="${releases}">
      <button type="button" class="secondary copy-release">Copy link</button></div>
      <label class="check"><input type="checkbox" name="daily">Check on startup once a day</label>
      <p class="hint">Install updates manually. GitHub receives your IP address and counts downloads of the daily version file. Update checks send no drawings, prompts or device ID.</p>`)
    const auto=editor.$('dialog [name=daily]'),copy=editor.$('dialog .copy-release')
    auto.checked=read('auto')==='true'
    auto.onchange=()=>{
      try {localStorage.setItem(key+'auto',String(auto.checked))}
      catch {
        auto.checked=!auto.checked
        editor.$('dialog .update-status').textContent='Allow local storage to save this preference.'
        return
      }
      if (auto.checked) daily()
    }
    copy.onclick=async()=>{
      try {await navigator.clipboard.writeText(releases);copy.textContent='Copied'}
      catch {copy.previousElementSibling.select();copy.textContent='Press Ctrl+C'}
    }
    editor.$('dialog .actions').insertAdjacentHTML('afterbegin','<button type="button" class="check-now">Check now</button>')
    editor.$('dialog .check-now').onclick=()=>check(false)
    render()
  }
  daily()
  return {label,open}
}
