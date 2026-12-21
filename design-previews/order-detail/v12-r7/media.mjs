import assert from 'node:assert/strict'
import {chromium} from 'playwright'
import {fileURLToPath} from 'node:url'
const browser=await chromium.launch()
const base=new URL('review/',import.meta.url)
try {
 const page=await browser.newPage({viewport:{width:1745,height:860},deviceScaleFactor:1})
 const errors=[]
 page.on('pageerror',e=>errors.push(e.message))
 page.setDefaultTimeout(3500)
 await page.goto(new URL('preview.html?order=1',base).href)
 const dialog=page.locator('.zdm-media-preview:visible')
 const img=dialog.locator('img')
 const close=dialog.locator('.t-dialog__close')
 const button=page.locator('.photo')
 async function fit(){
  await img.evaluate(el=>el.decode())
  await page.waitForTimeout(300)
  const [w,h]=await page.evaluate(()=>[innerWidth,innerHeight])
  const bounds=await dialog.boundingBox()
  assert.ok(Math.abs(bounds.width-Math.min(960,w*.94))<2)
  assert.ok(Math.abs(bounds.x+bounds.width/2-w/2)<12)
  for(const node of [dialog,dialog.locator('.t-dialog__header'),close,img]){
    const rect=await node.boundingBox()
    assert.ok(rect.width>0&&rect.height>0&&rect.y>=0&&rect.y+rect.height<=h+1&&rect.x>=0&&rect.x+rect.width<=w+1,JSON.stringify(rect))
  }
  assert.equal(await img.evaluate(el=>getComputedStyle(el).objectFit),'contain')
  assert.equal(await dialog.locator('.t-dialog__footer:visible').count(),0)
  assert.equal(await page.locator('.t-image-viewer').count(),0)
  assert.equal(await page.locator('.t-dialog__mask:visible').count(),1)
 }
 async function open(){
  await img.waitFor()
  await fit()
  const title=await page.locator('.description h3 .clipped').getAttribute('aria-label')
  assert.equal(await img.getAttribute('alt'),title)
  assert.ok((await dialog.locator('.t-dialog__header').innerText()).includes(title))
  assert.equal(await img.getAttribute('src')===await button.locator('img').getAttribute('src'),true)
 }
 async function closed(id){
  await dialog.waitFor({state:'hidden'})
  assert.equal(await page.locator('[aria-selected=true].product').getAttribute('id'),id)
  assert.equal(await page.locator('.zdm-media-preview img').count(),0)
 }
 await button.click()
 await open()
 await page.screenshot({path:fileURLToPath(new URL('12-image.png',base)),animations:'disabled'})
 await img.click()
 assert.equal(await dialog.count(),1)
 await close.click()
 await closed('line-2')
 await button.press('Enter')
 await open()
 await page.keyboard.press('Escape')
 await closed('line-2')
 await page.locator('#line-3').click()
 await button.press('Space')
 await open()
 await page.setViewportSize({width:920,height:460})
 await fit()
 // Test-only portrait fixture, no modification to the product image or preview file.
 await img.evaluate(el=>{el.src='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="600" height="1600"><rect width="600" height="1600" fill="gray"/></svg>')})
 await fit()
 await page.mouse.click(6,220)
 await closed('line-3')
 assert.deepEqual(errors,[])
 console.log('Product media dialog OK')
} finally {await browser.close()}
