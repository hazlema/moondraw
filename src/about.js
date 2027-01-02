import drawing from './cow.svg'
import {parseArt,remap} from './svg.js'
import {logo} from './shell.js'
import {mountAbout} from './moontools.js'

export function showAbout(editor) {
  const scene=parseArt(drawing)
  // Keep paint IDs separate from open artwork in the same shadow root.
  remap(scene,()=>editor.fresh())
  editor.modal('MoonDraw','<div class="about"></div>')
  const dialog=editor.$('dialog')
  dialog.querySelector('h2').innerHTML=logo
  mountAbout(dialog,scene,__version,{desktop:editor.options.desktop,owner:editor.events.signal})
}
