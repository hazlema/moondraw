import {esc} from './svg.js'
import {icon} from './shell.js'
import {capabilities,checkOptions} from './provider-options.js'

const effortLabels={none:'None',minimal:'Minimal',low:'Low',medium:'Medium',high:'High',xhigh:'Extra high',max:'Max',ultra:'Ultra',persistent:'Persistent'}
const option=(value,label=value)=>`<option value="${esc(value)}">${esc(label)}</option>`
const defaults=()=>({model:'',effort:'',fast:false})
const providerFor=(providers,id)=>providers?.find(p=>p.id===id)
const describe=({model,effort,fast})=>[model,effortLabels[effort],fast?'Fast':''].filter(Boolean).join(' · ')

export const settingsMethods={
  loadAgentSettings() {
    this.providers=this.options.providers
    this.agentProfiles={}
    if (!this.providers) return
    let saved
    try {saved=JSON.parse(localStorage.getItem(this.options.recovery+'.agent'))} catch {}
    for (const p of this.providers) {
      const profile=saved?.profiles?.[p.id]
      if (profile && !checkOptions(p,profile)) {
        const {model='',effort='',fast=false}=profile
        this.agentProfiles[p.id]={model,effort,fast}
      }
    }
    // Never send artwork to a different CLI just because the saved one
    // disappeared. The original bridge used Codex when first opened.
    this.providerId=saved?.provider || 'codex'
    this.agentMode=saved?.mode!=='manual' && providerFor(this.providers,this.providerId)?'connected':'manual'
  },
  setAgentMode(mode) {
    this.agentMode=mode
    this.syncAgent()
    if (!this.providers || !this.options.recovery) return
    try {
      const preferences={mode,provider:this.providerId,profiles:this.agentProfiles}
      localStorage.setItem(this.options.recovery+'.agent',JSON.stringify(preferences))
    } catch {this.notice('Agent settings will last until this window closes.')}
  },
  agentConfig() {
    if (!this.providers || this.agentMode==='manual') return {}
    return {provider:this.providerId,...(this.agentProfiles[this.providerId] || defaults())}
  },
  agentLabel() {
    if (this.agentMode==='manual') return {name:'Copy & paste'}
    const provider=providerFor(this.providers,this.providerId)
    const config=this.agentConfig()
    return {name:provider?.name || this.options.agentName || 'Local agent',detail:describe(config),fast:config.fast}
  },
  agentSettings() {
    let providers=this.providers
    const profiles=structuredClone(this.agentProfiles)
    let current
    const offline=!providers
    this.modal('Agent settings',`
      <div class="agent-settings">
        <div class="provider-row">
          <label>Provider<select name="provider" autofocus></select></label>
          ${offline?'':`<button type="button" class="secondary rescan" aria-label="Refresh installed providers" title="Refresh installed providers">${icon('refresh-cw',16)}</button>`}
        </div>
        <div class="agent-fields"></div>
        <p class="hint agent-hint" role="status"></p>
      </div>`, 'Save settings',()=>{
        remember()
        if (current) {
          const problem=checkOptions(current,profiles[current.id])
          if (problem) throw Error(problem)
          this.providerId=current.id
        }
        this.providers=providers
        this.agentProfiles=profiles
        this.setAgentMode(current?'connected':'manual')
      })
    const box=this.$('.agent-settings'),select=box.querySelector('[name=provider]')
    const fields=box.querySelector('.agent-fields'),hint=box.querySelector('.agent-hint')
    const field=name=>fields.querySelector('[name="'+name+'"]')
    const model=()=>field('model').value==='custom'?field('custom-model').value.trim():field('model').value
    const remember=()=>{
      if (!current) return
      profiles[current.id]={model:model(),effort:field('effort').value,fast:field('fast').checked}
    }
    const update=(effort=field('effort').value,fast=field('fast').checked)=>{
      const custom=field('model').value==='custom'
      field('custom-model').parentElement.hidden=!custom
      field('custom-model').required=custom
      const caps=capabilities(current,model())
      const level=field('effort'),speed=field('fast')
      level.parentElement.hidden=!caps.efforts.length
      level.innerHTML=option('','CLI default')+caps.efforts.map(e=>option(e,effortLabels[e])).join('')
      level.value=caps.efforts.includes(effort)?effort:''
      speed.closest('.speed').hidden=!current.fast
      speed.disabled=!caps.fast
      speed.checked=caps.fast && fast
      box.querySelector('.speed small').textContent=caps.fast?'May use more credits or quota.':'Choose a model that supports fast mode.'
      hint.textContent=(caps.images?'':'Vector selections only. ')+
        (current.id==='opencode'?'Effort uses the selected model’s variant. ':'')+
        'Changes apply to new requests on all pages. Your CLI handles sign-in and usage.'
    }
    const render=()=>{
      current=providerFor(providers,select.value)
      this.$('dialog .error').hidden=true
      fields.replaceChildren()
      if (!current) {
        hint.textContent='Copy a prompt to your model and paste its SVG reply here.'
        if (offline) fields.innerHTML='<p class="setup">To use installed CLIs, run <code>npm start</code> in the MoonDraw folder and open <a href="http://127.0.0.1:4321" target="_blank" rel="noopener noreferrer">127.0.0.1:4321</a>.</p>'
        else if (!providers.length) fields.innerHTML='<p class="setup">No supported CLI found on the server’s PATH. Install Codex, Claude Code, Gemini CLI, OpenCode or Cursor Agent, then refresh.</p>'
        return
      }
      const profile=profiles[current.id] || defaults()
      const placeholder=current.id==='opencode'?'provider/model':'Exact model ID'
      fields.innerHTML=`
        <label>Model<select name="model">
          ${option('','CLI default')}${current.models.map(m=>option(m.id)).join('')}${option('custom','Custom model…')}
        </select></label>
        <label>Model ID<input name="custom-model" type="text" maxlength="128" placeholder="${placeholder}" autocomplete="off" spellcheck="false"></label>
        <label>Effort<select name="effort"></select></label>
        <label class="speed"><span>${icon('zap',16)} Fast mode<small></small></span><input name="fast" type="checkbox"></label>`
      const choice=field('model')
      const custom=profile.model && !current.models.some(m=>m.id===profile.model)
      choice.value=custom?'custom':profile.model
      if (custom) field('custom-model').value=profile.model
      choice.onchange=()=>{
        update()
        if (choice.value==='custom') field('custom-model').focus()
      }
      field('custom-model').oninput=()=>update()
      update(profile.effort,profile.fast)
    }
    const choices=id=>{
      select.innerHTML=(providers || []).map(p=>option(p.id,p.name)).join('')+option('manual','Copy & paste')
      select.value=providerFor(providers,id)?id:'manual'
      render()
    }
    choices(this.agentMode==='connected'?this.providerId:'manual')
    select.onchange=()=>{remember();render()}
    const rescan=box.querySelector('.rescan')
    if (rescan) rescan.onclick=async()=>{
      rescan.disabled=true
      try {
        const response=await fetch('/providers',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}',redirect:'error'})
        if (!response.ok) throw Error()
        const data=await response.json()
        if (!box.isConnected || !this.$('dialog').open) return
        remember()
        providers=data.providers
        choices(select.value)
        hint.textContent=providers.length+' installed '+(providers.length===1?'CLI':'CLIs')+' found.'
      } catch {hint.textContent='Could not refresh. Check that the local server is running.'}
      finally {rescan.disabled=false}
    }
  }
}
