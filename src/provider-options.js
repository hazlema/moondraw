// Used by both the settings form and the loopback bridge. A custom model is
// an identifier, never a command, a filename or additional CLI arguments.
export const validModel=id=>typeof id==='string' && id.length<=128 &&
  /^[a-zA-Z0-9][a-zA-Z0-9._:+/-]*(?:\[1m\])?$/.test(id) && !id.includes('..') && !id.includes('//')

export function capabilities(provider,model='') {
  const preset=provider.models.find(m=>m.id===model)
  let {efforts,fast,images}=provider
  if (provider.id==='claude') {
    if (/haiku/.test(model)) efforts=[]
    else if (/sonnet/.test(model)) efforts=['low','medium','high']
    fast=fast && /^(opus|fable|claude-(opus|fable)-5)($|-|\[)/.test(model)
  }
  return {efforts:preset?.efforts??efforts,fast:preset?.fast??fast,images:preset?.images??images}
}

export function checkOptions(provider,{model='',effort='',fast=false},hasImage=false) {
  if (model!=='' && !validModel(model)) return 'Enter a valid model ID.'
  if (model && provider.id==='opencode' && !/^[^/]+\/.+/.test(model)) return 'Use provider/model for OpenCode.'
  const caps=capabilities(provider,model)
  if (effort!=='' && !caps.efforts.includes(effort)) return 'Choose an effort supported by this model.'
  if (typeof fast!=='boolean' || fast && !caps.fast) return 'Fast mode is unavailable for this model.'
  if (hasImage && !caps.images) return 'This provider or model only accepts vectors. Choose another provider for a selection with images.'
}
