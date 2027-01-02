import {build} from 'esbuild'
import {readFileSync, writeFileSync, mkdirSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
process.chdir(fileURLToPath(new URL('.',import.meta.url)))
const read=file=>readFileSync(file,'utf8')
const {version}=JSON.parse(read('package.json'))
const font=readFileSync('node_modules/@fontsource-variable/dm-sans/files/dm-sans-latin-wght-normal.woff2').toString('base64')
const license=['paper/LICENSE.txt','lucide-static/LICENSE','@fontsource-variable/dm-sans/LICENSE'].map(path=>read('node_modules/'+path)).join('\n').replace(/[ \t]+$/gm,'')
const favicon=readFileSync('src/moondraw-favicon.png','base64')
const icons={}
for (const key of read('src/icons.txt').trim().split(/\s+/)) {
  icons[key]=read('node_modules/lucide-static/icons/'+key+'.svg').split(/<svg[^>]*>/)[1].split('</svg>')[0].trim().replace(/\s{2,}/g,' ')
}
const result=await build({
  entryPoints:['src/editor.js'], bundle:true, minify:true, write:false, format:'iife', globalName:'MoonDraw',
  platform:'browser', target:'es2022',loader:{'.svg':'text','.css':'text'}, legalComments:'none',
  define:{__icons:JSON.stringify(icons),__font:JSON.stringify(font),__version:JSON.stringify(version)}
})
const code='/*! Third-party notices\n'+license.replaceAll('*/','* /')+'\n*/\n'+result.outputFiles[0].text
mkdirSync('dist',{recursive:true})
writeFileSync('dist/moondraw.js',code)
const html=read('src/index.html').replace('/*favicon*/',favicon).replace('/*bundle*/',()=>code.replace(/<\/script/gi,'<\\/script'))
writeFileSync('MoonDraw.html',html)
console.log('Built MoonDraw.html and dist/moondraw.js')
