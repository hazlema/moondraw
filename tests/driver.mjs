import {chromium} from 'playwright-core'
import {existsSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
export const file=new URL('../MoonDraw.html',import.meta.url).href
export async function openBrowser() {
  return chromium.launch({executablePath:process.env.CHROME_PATH || ['/usr/bin/google-chrome','/usr/bin/chromium','/usr/bin/chromium-browser'].find(existsSync),headless:true})
}
export async function openPage(browser, viewport={width:1440,height:900}) {
  const page=await browser.newPage({viewport})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.stack))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,260))})
  await page.goto(file)
  await page.evaluate(()=>document.fonts.ready)
  page.setDefaultTimeout(3000)
  return {page,errors}
}
export async function shot(page,name) {
  return page.screenshot({path:'/tmp/moondraw-'+name+'.png',animations:'disabled'})
}
if (process.argv[1]===fileURLToPath(import.meta.url)) {
  const browser=await openBrowser()
  try {
    const {page,errors}=await openPage(browser)
    for (const [width,height] of [[1440,900],[1280,720],[390,844],[820,640]]) {
      await page.setViewportSize({width,height})
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))))
      await shot(page,width)
    }
    console.log(await page.title(),errors)
  } finally {await browser.close()}
}
