// Adapter for the drawing generator only. The scene, asset store and rig UI
// continue to belong to MoonCut. Dropping a draft disposes its entire editor.
function drawingSurface(panel, stage, dialog, showResult, notify) {
  const draw=panel.querySelector('#startDrawing')
  const toggle=panel.querySelector('#expandDrawing')
  const name=panel.querySelector('#generatedName')
  const image=panel.querySelector('#generatedArt')
  const contrast=panel.querySelector('#generateContrast')
  const count=panel.querySelector('#generateParts')
  let host,editor,baseline,restoredEdit
  function wide(enabled) {
    panel.classList.toggle('drawingWide',enabled)
    toggle.textContent=enabled?'Show generator':'Expand editor'
  }
  function dispose() {
    editor?.destroy()
    host?.remove()
    host=editor=baseline=null
    restoredEdit=false
    panel.classList.remove('drawingOpen')
    wide(false)
    toggle.hidden=draw.hidden=true
  }
  function show(draft,shader) {
    dispose()
    if (shader) return
    draw.hidden=!!draft
    if (!draft) return
    restoredEdit=!!draft.hasMoonDrawEdit
    panel.classList.add('drawingOpen')
    image.hidden=contrast.hidden=count.hidden=true
    toggle.hidden=false
    host=document.createElement('div')
    host.id='moonDrawHost'
    stage.append(host)
    // Keep input and dropping within the editor that received the gesture.
    for (const type of ['keydown','dragover','drop']) host.addEventListener(type,e=>e.stopPropagation())
    let loading=true,previousName
    editor=new MoonDraw.SvgEditor(host,{
      svg:draft.svg,name:draft.name,
      onChange(svg,{name:title,kind}) {
        if (loading) return
        draft.svg=svg
        if (kind==='load' || previousName!==title) name.value=title
        previousName=title
        name.dispatchEvent(new Event('input'))
      }
    })
    const mounted=editor
    mounted.ready.then(()=>{
      if(editor!==mounted) return
      previousName=editor.title
      baseline=editor.current
      loading=false
    }).catch(error=>{
      if (editor!==mounted) return
      dispose()
      image.hidden=contrast.hidden=count.hidden=false
      notify(error.message,true)
    })
    wide(true)
  }
  draw.onclick=()=>showResult({name:'Untitled',svg:'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 720" width="960" height="720"/>',parts:0,url:''})
  toggle.onclick=()=>wide(!panel.classList.contains('drawingWide'))
  dialog.addEventListener('close',dispose,{once:true})
  return {
    show,dispose,
    busy(value){
      if(host) host.inert=value
      draw.disabled=value
    },
    problem(message){editor?.notice(message)},
    hasChanges(){return editor && (restoredEdit || editor.current!==baseline || !!editor.waiting)},
    sync(draft) {
      if (!editor) return
      if (editor.pending || editor.drag || editor.pen) throw Error('Finish the current edit first.')
      const snapshot=editor.exportSVG()
      const doc=SvgRig.parse(snapshot)
      // A clipped object moves as a unit. Separating the outline into one rig
      // part and the clipped content into another would drop the clip target.
      for (const frame of doc.querySelectorAll('[data-md-frame]')) frame.setAttribute('data-part','')
      if (![...doc.querySelectorAll('path,rect,circle,ellipse,text,line,polygon,polyline,use')].some(el=>!el.closest('defs,mask,clipPath,[display="none"],[visibility="hidden"]'))) throw Error('Draw something first.')
      draft.svg=new XMLSerializer().serializeToString(doc)
      draft.hasMoonDrawEdit=this.hasChanges()
    }
  }
}
