// Distributed with each app so standalone builds need no sibling checkout.
export function mountAbout(dialog,scene,version,{desktop=false,owner}={}) {
  const about=dialog.querySelector('.about')
  const names=['MoonDraw','MoonCut','MoonGen']
  const links=names.map(name=>{
    const url='github.com/hazlema/'+name.toLowerCase()
    return '<li><strong>'+name+'</strong><a target="_blank" rel="noopener noreferrer" href="https://'+url+'">'+url+'</a></li>'
  }).join('')
  about.innerHTML='<div class="about-sky"><button type="button" aria-label="Make the cow jump again" hidden>'+
    '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 10a9 9 0 1 1 2 8M3 4v6h6"/></svg></button></div>'+
    '<div class="about-info"><h3>MoonTools</h3><ul>'+links+'</ul><h3>Contributors</h3>'+
    '<div class="about-credits"><a target="_blank" rel="noopener noreferrer" href="https://www.frostyscorner.info/" title="www.frostyscorner.info">Frosty ↗</a><span>Astra</span><span>Opus</span><span>Neon</span></div></div>'
  const footer=dialog.querySelector('.actions, .foot')
  let status=footer.querySelector('.about-version')
  if (!status) {
    status=document.createElement('span')
    status.className='about-version'
    status.setAttribute('role','status')
    footer.prepend(status)
  }
  status.textContent='Version '+version
  // The desktop shells deliberately block navigation. Offer the same URLs
  // as copy actions, with selectable text if clipboard access is unavailable.
  if (desktop) for (const link of about.querySelectorAll('a')) {
    link.title='Copy '+link.href
    link.setAttribute('aria-label',link.title)
    link.onclick=async event=>{
      event.preventDefault()
      try {
        await navigator.clipboard.writeText(link.href)
        status.textContent='Link copied'
      } catch {
        status.textContent=link.href
      }
    }
  }
  scene.setAttribute('role','img')
  scene.setAttribute('aria-label','A cow jumping over a smiling moon')
  const replay=about.querySelector('.about-sky button')
  replay.before(scene)
  if (!scene.animate || !scene.getAnimations) return
  const motion=matchMedia('(prefers-reduced-motion: reduce)')
  let back=false,flight
  function play() {
    if (flight?.finished()) back=!back
    flight?.stop()
    flight=jump(scene,back)
  }
  function reset() {
    flight?.stop()
    flight=null
    back=false
    scene.querySelector('[data-part="jump-trail"]').removeAttribute('transform')
    replay.hidden=motion.matches
    if (!motion.matches) play()
  }
  const events=new AbortController()
  const close=()=>{flight?.stop();events.abort()}
  dialog.addEventListener('close',()=>{
    // A queued close event can arrive after the same dialog has reopened.
    if (!dialog.open || !dialog.contains(scene)) close()
  },{signal:events.signal})
  owner?.addEventListener('abort',close,{signal:events.signal})
  motion.addEventListener('change',reset,{signal:events.signal})
  replay.onclick=play
  reset()
}

// All the parts share one clock. The hooves leave the cloud at 16% and
// touch down at 78%. Mirror the flight on replay to jump back home.
function jump(scene,back) {
  const part=name=>scene.querySelector('[data-part="'+name+'"]')
  const timing={duration:2600,fill:'both'}
  const sign=back?-1:1
  const pose=(offset,x,y,angle,w,h=w,easing='linear')=>({offset,easing,
    transform:`translate(${back?1200-x:x}px,${y}px) rotate(${sign*angle}deg) scale(${sign*w},${h}) translate(-600px,-330px)`})
  const flight=part('cow').animate([
    pose(0,164,643,0,.62),
    pose(.045,164,643,0,.62,.62,'ease-in-out'),
    pose(.115,150,689,3,.67,.5,'ease-in'),
    // The cow comes forward over the moon, then pitches nose down for
    // landing. Keep the original illustration's spread at the apex.
    ...Array.from({length:21},(_,i)=>{
      const t=i/20,lift=4*t*(1-t)
      const pitch=16*Math.sin(Math.PI*Math.max(0,t-.45)/.55)**2
      const angle=-7+12*t-lift*(20-18*t)+pitch
      return pose(.16+.62*t,164+872*t,628-326*lift,angle,.62+.38*lift**2)
    }),
    pose(.825,1049,689,2,.68,.5,'ease-out'),
    pose(.89,1036,624,-3,.6,.65,'ease-in-out'),
    pose(.95,1036,647,1,.63,.61,'ease-out'),
    pose(1,1036,643,0,.62)
  ],timing)

  // Pivot the original SVG limbs at their joints. The tail and bell
  // follow through after the body has landed.
  function pivot(name,x,y,keys,local=false) {
    const origin=local?'':` translate(${-x}px,${-y}px)`
    part('cow-'+name).animate(keys.map(([offset,angle])=>({offset,easing:'ease-in-out',
      transform:`translate(${x}px,${y}px) rotate(${angle}deg)${origin}`})),timing)
  }
  function leg(name,x,y,rest,reach) {
    const start=reach<0 ? .12 : .16
    pivot('leg-'+name,x,y,[[0,rest],[start,rest],[.34,reach],[.5,reach],[.74,rest],[.82,rest*.5],[1,rest]],true)
  }
  leg('back-far',430,385,16,78)
  leg('back-near',446,398,-6,48)
  leg('front-far',745,388,-12,-76)
  leg('front-near',692,402,6,-52)
  pivot('head',815,255,[[0,5],[.11,17],[.25,-5],[.48,8],[.7,-2],[.83,19],[.91,0],[1,5]],true)
  pivot('tail',404,308,[[0,-27],[.14,-4],[.26,-32],[.51,0],[.76,12],[.87,-36],[1,-27]])
  pivot('bell',778,398,[[0,0],[.18,34],[.38,-6],[.5,14],[.78,-30],[.86,17],[.93,-7],[1,0]],true)
  for (const [side,d] of [['left',-1],['right',1]]) {
    pivot('ear-'+side,d*86,-50,[[0,0],[.13,14*d],[.26,-9*d],[.45,0],[.78,-18*d],[.84,22*d],[.92,0],[1,0]])
    part('cow-eye-'+side).animate([0,.075,.095,.115,.79,.81,.83,1].map(offset=>({
      offset,transform:`translateY(-20px) scaleY(${offset===.095 || offset===.81 ? .08 : 1}) translateY(20px)`
    })),timing)
    const start=d===sign ? .78 : .07
    part('cloud-'+side).animate([[start,0],[start+.045,27],[start+.105,-9],[start+.18,0]].map(([offset,y])=>
      ({offset,translate:'0 '+y+'px',easing:'ease-in-out'})),timing)
  }
  const trail=part('jump-trail')
  trail.setAttribute('transform',back?'translate(1200 0) scale(-1 1)':'translate(0 0)')
  for (const [i,spark] of [...trail.children].entries()) {
    const start=.2+(i<4?i*2:(i-4)*2+1)*.029
    spark.animate([{offset:0,opacity:0},{offset:start,opacity:0},{offset:start+.045,opacity:1},
      {offset:start+.18,opacity:1},{offset:start+.36,opacity:0},{offset:1,opacity:0}],timing)
  }
  part('moon-face').animate([0,.18,.46,.75,1].map((offset,i)=>({
    offset,transform:`translate(${sign*[0,-12,0,12,0][i]}px,${[0,-3,-17,-3,0][i]}px)`,easing:'ease-in-out'
  })),timing)
  const tracks=scene.getAnimations({subtree:true})
  return {finished:()=>flight.playState==='finished',stop:()=>tracks.forEach(track=>track.cancel())}
}
