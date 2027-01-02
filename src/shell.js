import mark from './moondraw-icon.svg'
import wordmark from './moondraw-wordmark.svg'
import {esc} from './svg.js'
import {operations} from './paths.js'

const custom={
  select:'<path fill="currentColor" stroke-width="1.2" d="M5 3L21 13 13 14 9 21Z"/>',
  node:'<path d="M4 4L20 13 12 14 8 21Z"/><rect x="2" y="2" width="4" height="4" fill="currentColor"/>',
  builder:'<circle cx="9" cy="10" r="7"/><circle cx="15" cy="10" r="7"/><path fill="currentColor" stroke="none" d="M12 3.68a7 7 0 0 1 0 12.64 7 7 0 0 1 0-12.64Z"/><path d="M17 16v6m-3-3h6"/>',
  ellipse:'<ellipse cx="12" cy="12" rx="10" ry="8"/>',
  line:'<path d="M5 19L19 5"/><circle cx="4" cy="20" r="1.5"/><circle cx="20" cy="4" r="1.5"/>',
  inside:'<circle cx="12" cy="12" r="9"/><path d="M4 16L10 10 17 19M14 14L18 10 21 13"/><circle cx="14" cy="7" r="1.2" fill="currentColor"/>',
  mask:'<rect x="2" y="4.5" width="20" height="15" rx="2"/><circle cx="12" cy="12" r="5" fill="currentColor" stroke="none"/>',
  union:'<path d="M3 3H15V9H21V21H9V15H3Z" fill="currentColor" stroke-width="1.1"/>',
  difference:'<path d="M3 3H15V9H9V15H3Z" fill="currentColor" stroke-width="1.1"/><path d="M16 9H21V21H9V16" stroke-dasharray="1.5 2.5"/>',
  intersection:'<path d="M9 15H3V3H15V9M15 9H21V21H9V15" opacity=".7"/><rect x="9" y="9" width="6" height="6" fill="currentColor"/>',
  exclusion:'<path d="M3 3H15V9H9V15H3ZM9 15H15V9H21V21H9Z" fill="currentColor" stroke-width="1.1"/>',
  division:'<path d="M3 3H15V8H8V15H3ZM10 10H15V15H10Z" fill="currentColor" stroke-width="1"/><path d="M17 9H21V21H9V17" opacity=".7"/>',
  cutpath:'<path d="M3 16V4H16V8M20 14V20H14M7 20L20 7"/>',
  swap:'<path d="M5 6H18L14 2M19 18H6L10 22"/>',
  align:'<path d="M3 3V21M7 6H21V10H7ZM7 14H15V18H7Z"/>',
  'pick-color':'<path d="M3 19L14 8 16 10 5 21H3ZM13 6L18 11M16 7L20 3 21 4 17 8"/>'
}
const icons={...__icons,...custom}
export const icon=(key,size=17)=>`<svg aria-hidden="true" class="ico" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${icons[key]||''}</svg>`
// Keep paint IDs in the brand artwork separate from the open drawing.
const brandImage=(image,cls,alt)=>`<img class="${cls}" src="data:image/svg+xml,${encodeURIComponent(image)}" alt="${alt}" draggable="false">`
export const logo=brandImage(mark,'mark','')+brandImage(wordmark,'wordmark','MoonDraw')
export function button(action,glyph,title,extra='',label='',size=17) {
  const text=title.split('  ')[0]
  return `<button type="button" data-cmd="${action}" aria-label="${esc(text)}" data-tip="${esc(title)}" ${extra}>${glyph?icon(glyph,size):''}${label?'<span>'+esc(label)+'</span>':''}</button>`
}
// Keep the number input as the single tab stop. Pointer users get the same
// two directions next to the unit without having to focus the field first.
export function spinner(title,content,kind='number') {
  const name=esc(title.length===1?title:title[0].toLowerCase()+title.slice(1))
  return `<div class="${kind} spinner"><label>${content}</label><div class="spin-arrows">
    <button type="button" tabindex="-1" data-step="1" aria-label="Increase ${name}">${icon('chevron-up',12)}</button>
    <button type="button" tabindex="-1" data-step="-1" aria-label="Decrease ${name}">${icon('chevron-down',12)}</button>
  </div></div>`
}
const nodeHint='Drag a box to select nodes. Shift adds to the selection.'
export const tools={
  select:['select','Move','V','Drag to move. Shift-click to add, double-click to go inside.'],
  node:['node','Node','A',nodeHint+' Double-click a segment to add a midpoint.'],
  builder:['builder','Shape Builder','B','Click to isolate a region. Drag to merge. Alt-drag to remove. Shift-click to change the selection.'],
  pen:['pen-tool','Pen','P','Click for corners or drag for curves. Click the first node to close, Enter to finish.'],
  pencil:['pencil','Pencil','N','Drag to draw a freehand line.'],
  line:['line','Line','L','Drag to draw. Shift constrains the angle.'],
  rect:['square','Rectangle','R','Drag to draw a rectangle. Shift makes a square.'],
  ellipse:['ellipse','Ellipse','E','Drag to draw an ellipse. Shift makes a circle.'],
  star:['star','Star','S','Drag to draw a star. Shift keeps its proportions.'],
  polygon:['hexagon','Polygon','Y','Drag to draw a polygon.'],
  text:['type','Text','T','Click to type, drag a box to wrap text, or click existing lettering to edit it.'],
  pipette:['pipette','Eyedropper','I','Click an object to sample its fill. Shift samples the stroke.'],
  hand:['hand','Hand','H','Drag to pan. Scroll to zoom.'],
  zoom:['zoom-in','Zoom','Z','Click to zoom in. Alt-click to zoom out.']
}
export const shortcuts = {
  new:'Ctrl+N',open:'Ctrl+O',save:'Ctrl+S',export:'Ctrl+Shift+S',undo:'Ctrl+Z',redo:'Ctrl+Shift+Z',
  copy:'Ctrl+C',cut:'Ctrl+X',paste:'Ctrl+V',duplicate:'Ctrl+D',delete:'Delete',all:'Ctrl+A',none:'Esc',
  group:'Ctrl+G',ungroup:'Ctrl+Shift+G',front:'Home',back:'End',raise:'Page Up',lower:'Page Down',
  inside:'D',grid:"'",snap:'%', fit:'0',actual:'1',fitselection:'2',rulers:'Shift+R',agent:'Ctrl+K',
  union:'Ctrl++',difference:'Ctrl+−',intersection:'Ctrl+*',exclusion:'Ctrl+^',division:'Ctrl+/',cutpath:'Ctrl+Alt+/',
  combine:'Ctrl+Alt+K',breakapart:'Ctrl+Shift+K',convert:'Ctrl+Shift+C','tool-builder':'B',help:'?',sidebar:'F'
}
export const menus={
  File:[
    ['new','New drawing','file-plus-2'],['open','Open SVG…','folder-open'],['place','Place SVG or image…','image'],
    ['sample','Open Starling example','star'],null,['document','Document settings…','settings-2'],['rename','Rename','file-pen-line'],
    null,['save','Save SVG','save'],['save-as','Save as…','save-pen'],['export','Export…','download']
  ],
  Edit:[
    ['undo','Undo','undo-2'],['redo','Redo','redo-2'],null,['cut','Cut','scissors'],['copy','Copy as SVG','copy'],['paste','Paste','clipboard-paste'],
    ['duplicate','Duplicate','copy-plus'],['delete','Delete','trash-2'],null,['all','Select all'],['none','Deselect'],['agent','Ask agent','sparkles']
  ],
  Object:[
    ['group','Group','group'],['ungroup','Ungroup','ungroup'],null,['inside','Draw inside','inside'],['clip','Clip inside bottom shape','inside'],
    ['mask','Use top layer as mask','mask'],['release','Release mask','unlink'],null,
    ['front','Bring to front','bring-to-front'],['raise','Raise','move-up'],['lower','Lower','move-down'],['back','Send to back','send-to-back'],
    null,['flip-x','Flip horizontally','flip-horizontal-2'],['flip-y','Flip vertically','flip-vertical-2'],['alignMenu','Align…','align']
  ],
  Path:[['tool-builder','Shape Builder','builder'],null,
    ...Object.entries(operations).map(([id,label])=>[id,label,({convert:'spline',breakapart:'ungroup',combine:'combine'})[id]||id])],
  View:[
    ['fit','Fit drawing','maximize'],['actual','Actual size','focus'],['fitselection','Zoom to selection','scan'],null,
    ['grid','Show grid','grid-3x3'],['gridMenu','Grid settings…','settings-2'],['snap','Enable snapping','magnet'],['snapMenu','Snapping settings…','settings-2'],
    ['rulers','Show rulers','ruler'],['clearGuides','Clear guides'],['transparent','Transparency grid'],['sidebar','Toggle panels','panel-right']
  ],
  Help:[['help','Tools & shortcuts','keyboard'],['guide','Drawing together','sparkles'],['about','About MoonDraw','circle-help']]
}
export const alignments=[['x','Left','start-vertical'],['cx','Horizontal center','center-vertical'],['r','Right','end-vertical'],['y','Top','start-horizontal'],['cy','Vertical center','center-horizontal'],['b','Bottom','end-horizontal']]
export function shell(standalone) {
  const tool=(id,hint='')=>button('tool-'+id,tools[id][0],tools[id][1]+'  '+tools[id][2]+(hint?'\n'+hint:''),'class="tool"','',20)
  const sep='<i class="sep"></i>'
  const split=(cmd,glyph,title)=>`<div class="split">${button(cmd,glyph,title,'','',18)}${button(cmd+'Menu','chevron-down',title.split('  ')[0]+' settings','class="more"','',13)}</div>`
  return `<div class="app" tabindex="-1">
    <header>
      <button class="brand" data-cmd="menu-File" aria-haspopup="menu" aria-label="MoonDraw file menu">${logo}</button>
      <nav>${Object.keys(menus).map(key=>`<button data-cmd="menu-${key}" aria-haspopup="menu">${key}</button>`).join('')}</nav>
      ${standalone?`<div class="pages">
        ${button('add-page','plus','Add page','class="page-add"','',17)}
        <div class="page-tabs" role="tablist" aria-label="Pages"></div>
        ${button('pageMenu','chevron-down','Pages','class="page-menu" aria-haspopup="true"','',15)}
      </div>`:''}
      <div class="right">
        ${standalone?button('agent-settings','settings','Agent settings','class="agent-gear"'):''}
        ${button('undo','undo-2','Undo  Ctrl+Z')}${button('redo','redo-2','Redo  Ctrl+Shift+Z')}
        ${sep}${button('save','save','Save SVG  Ctrl+S','class="save"')}
        ${button('export','download','Export  Ctrl+Shift+S','class="primary export"','Export',16)}
        ${button('sidebar','panel-right','Toggle panels  F','class="sidebar-btn"')}
      </div>
    </header>
    <div class="bar">
      <div class="bar-scroll">
        <div class="tool-name"></div>${sep}
        <div class="tool-options"></div>
        <div class="bool-buttons">${Object.keys(operations).slice(0,6).map(k=>button(k,k,operations[k]+'  '+shortcuts[k],'','',18)).join('')}</div>
        ${sep}${button('inside','inside','Draw inside  D','class="inside"','Draw inside',18)}
        ${button('maskMenu','chevron-down','Masking options','class="more"','',13)}
        ${sep}${button('alignMenu','align','Align objects','class="align"','',18)}
        ${button('group','group','Group  Ctrl+G','class="group"','',18)}
        ${button('ungroup','ungroup','Ungroup  Ctrl+Shift+G','class="ungroup"','',18)}
      </div>
      <div class="bar-end">${split('grid','grid-3x3',"Grid  '")}${split('snap','magnet','Snapping  %')}${sep}
        ${button('zoom-out','minus','Zoom out','','',15)}
        <button class="zoom-value" data-cmd="zoomMenu" data-tip="Zoom options"><span data-zoom>100%</span>${icon('chevron-down',13)}</button>
        ${button('zoom-in','plus','Zoom in','','',15)}
      </div>
    </div>
    <aside class="rail" aria-label="Drawing tools">
      <div class="tools">
        ${tool('select')}${tool('node',nodeHint)}${tool('builder','Select shapes, then drag across regions to merge.')}${sep}
        ${tool('pen')}${tool('pencil')}${tool('line')}${sep}
        ${tool('rect')}${tool('ellipse')}${tool('star')}${tool('polygon')}${tool('text')}
        ${button('place','image','Place SVG or image','class="tool"','',19)}${sep}
        ${tool('pipette')}${tool('hand')}${tool('zoom')}
      </div>
      <div class="wells">
        <button data-cmd="paint-stroke" data-tip="Stroke color" aria-label="Stroke color"></button>
        <button data-cmd="paint-fill" data-tip="Fill color" aria-label="Fill color"></button>
        ${button('swap','swap','Swap fill and stroke  X','','',13)}
      </div>
    </aside>
    <section class="workspace">
      <div class="view" tabindex="0" aria-label="Drawing canvas">
        <div class="paper"></div>
        <canvas class="grid" aria-hidden="true"></canvas>
        <svg class="overlay" aria-hidden="true"></svg>
        <button class="context" data-cmd="escape" hidden></button>
        <span class="agent-hourglass" role="img" aria-label="Agent working" hidden>${icon('hourglass',18)}</span>
      </div>
      <div class="ask-area">
        <form class="ask">
          <button type="button" data-cmd="agentMenu" data-tip="Agent options" class="spark" aria-label="Agent options">
            ${icon('sparkles',18)}<span class="agent-name"></span><span class="fast-badge" hidden>${icon('zap',14)}</span>${icon('chevron-down',12)}
          </button>
          <button type="button" class="subject" data-cmd="fitselection" hidden></button>
          <input aria-label="Ask MoonDraw" maxlength="3000" autocomplete="off" placeholder="Describe a drawing or select something to edit…" />
          <kbd>Ctrl K</kbd><button class="submit" type="submit" aria-label="Send request" data-tip="Send request">${icon('arrow-up',18)}</button>
        </form>
      </div>
    </section>
    <aside class="side">
      <section class="layer-panel">
        <div class="tabs">
          <button data-cmd="layers">Layers</button><button data-cmd="history">History</button>
          <span class="spacer"></span>${button('new-group','folder-plus','New group','','',16)}${button('duplicate','copy-plus','Duplicate  Ctrl+D','','',16)}${button('delete','trash-2','Delete','','',16)}
        </div>
        <div class="tree"></div>
      </section>
      <div class="divider" title="Drag to resize panels"></div>
      <section class="properties">
        <div class="tabs">
          <button data-cmd="tab-style">Appearance</button><button data-cmd="tab-transform">Transform</button><button data-cmd="tab-effects">Effects</button>
        </div>
        <div class="inspector"></div>
      </section>
    </aside>
    <footer><span class="status"></span><span class="spacer"></span><span class="coords"></span><span class="resolution"></span>
    ${button('help','circle-help','Tools & shortcuts  ?','','',15)}</footer>
    <div class="type-measure" aria-hidden="true"></div>
    <div class="popup" hidden></div>
    <div class="toast" role="status" hidden></div>
    <div class="tip" hidden></div><div class="drag-tip" hidden></div>
    <input hidden type="file" class="open-file" accept=".svg,image/svg+xml">
    <input hidden type="file" class="place-file" accept=".svg,image/*">
    <dialog></dialog>
  </div>`
}
