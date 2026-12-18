import {chromium} from 'playwright'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
const out=new URL('./review/',import.meta.url)
const url=new URL('preview.html',out).href
const browser=await chromium.launch()
const errors=[]
try{
const page=await browser.newPage({viewport:{width:1745,height:860},locale:'zh-CN',deviceScaleFactor:1})
page.on('pageerror',e=>{console.log(e.message.slice(0,160));errors.push(e.message)})
page.setDefaultTimeout(4000)
const click=async(sel)=>page.locator(sel).first().click()
const wait=async()=>{
 await page.mouse.move(8,8)
 await page.evaluate(async()=>{await document.fonts.ready;await Promise.all([...document.images].map(i=>i.decode()))})
 await page.waitForTimeout(320)
}
async function shot(name) {
 await wait()
 await page.screenshot({path:fileURLToPath(new URL(name+'.png',out)),animations:'disabled'})
}
const pick=async id=>click('.goods-row[data-id="'+id+'"] .pick button')
const close=async()=>{await page.keyboard.press('Escape');await page.locator('.progress-view').first().waitFor({state:'hidden'})}
async function measure(){
 return page.evaluate(()=>{
   const progress=document.querySelector('.progress-view')?.getBoundingClientRect()
   const overflow=[...document.querySelectorAll('.grid,.order,.goods-row,.facts,.stage,.bar,.stages,.progress-view,.funds,.goods,.panel,.pick')].filter(e=>e.scrollWidth>e.clientWidth+3).map(e=>e.className)
   return {overflow,items:document.querySelectorAll('.stage').length,bounds:progress?[progress.x,progress.y,progress.width,progress.bottom].map(Math.round):[]}
 })
}
const plans=[11,12,13,14,15]
if(!process.argv.includes('--gallery')){
if(!process.argv.includes('--interactions'))
for(const simple of [false,true]){
 const name=simple?'simple':'complex'
 await page.goto(url+'?capture'+(simple?'&simple':'')+'#11')
 await page.locator('.grid').waitFor()
 assert.equal(await page.locator('.goods-row').count(),simple?2:8)
 assert.equal(await page.locator('.stage').count(),0)
 await shot(name+'-base')
 for(const v of plans){
  await page.goto(url+'?capture'+(simple?'&simple':'')+'#'+v)
  await page.locator('.v'+v).waitFor()
  await pick(simple?2:3)
  await page.locator('.mode'+v).waitFor()
  await shot(v+'-'+name)
  console.log(name,v,JSON.stringify(await measure()))
  assert.equal(await page.locator('.stage').count(),simple?2:4)
  if(!simple&&v===11){
    await click('[aria-label="查看售后记录"]')
    await page.locator('.record').first().waitFor()
    await shot('11-service')
    await click('.popup button:last-child')
    await page.locator('.popup').waitFor({state:'hidden'})
  }
  await close()
  if(!simple){
    await pick(1)
    await page.locator('.stage.error').waitFor()
    await shot(v+'-custom')
    await close()
  }
 }
}
if(!process.argv.includes('--shots')){
 await page.goto(url+'#11')
 await click('.tools > button')
 for(const v of plans){
  await page.locator('.tools').getByText(String(v),{exact:true}).first().click()
  await page.locator('.mode'+v).waitFor()
  await click('[aria-label="查看定制记录"]')
  await page.locator('.record').getByText('DZ26120104',{exact:true}).first().waitFor()
  await page.locator('.popup').getByText('关闭',{exact:true}).click()
  await page.locator('.popup').waitFor({state:'hidden'})
  await close()
  await pick(2)
  await click('[aria-label="查看物流记录"]')
  await page.locator('.record').first().waitFor()
  assert.equal(await page.locator('.record').count(),2)
  await page.locator('.popup').getByText('关闭',{exact:true}).click()
  await page.locator('.popup').waitFor({state:'hidden'})
  await close()
  await pick(3)
  await page.locator('.tools').getByText('简单订单',{exact:true}).click()
  await page.locator('.simple').waitFor()
  await page.locator('.stage').first().waitFor()
  assert.equal(await page.locator('.stage').count(),2)
  await page.locator('.tools').getByText('复杂订单',{exact:true}).click()
  await page.locator('.order:not(.simple)').waitFor()
  console.log('interactions OK',v)
 }
 for(const width of [1440,1280]){
  await page.setViewportSize({width,height:860})
  for(const v of plans){
   await page.locator('.tools').getByText(String(v),{exact:true}).first().click()
   await page.locator('.mode'+v).waitFor()
   await wait()
   const state=await measure()
   console.log(width,v,JSON.stringify(state))
   assert.deepEqual(state.overflow,[])
   assert.ok(state.bounds[3]<=860)
  }
 }
}
}
assert.deepEqual(errors,[])
console.log(browser.version(),'OK')
}finally{await browser.close()}
