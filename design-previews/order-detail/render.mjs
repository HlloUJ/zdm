import {chromium} from 'playwright'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
const output=new URL('./review/',import.meta.url)
const browser=await chromium.launch()
const errors=[]
try{
 const page=await browser.newPage({viewport:{width:1745,height:860},deviceScaleFactor:1,locale:'zh-CN'})
 page.on('pageerror',e=>{errors.push(e.message);console.log(e.message.slice(0,150))})
 page.setDefaultTimeout(3000)
 const url=new URL('preview.html',output).href
 const check=async()=> {
   await page.locator('.item').first().waitFor()
   await page.evaluate(async()=>{await document.fonts.ready;await Promise.all(Array.from(document.images,img=>img.decode()))})
   await page.waitForTimeout(180)
   assert.equal(await page.locator('.item').count(),5)
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false)
 }
 async function snap(name) {
   await page.mouse.move(1,1)
   await page.waitForTimeout(350)
   await page.screenshot({animations:'disabled',path:fileURLToPath(new URL(name+'.png',output)),fullPage:true})
 }
 for(let i=1;i<=5;i++){
   await page.goto(url+'?capture#0'+i)
   await check()
   console.log(i,await page.evaluate(()=>[document.body.scrollHeight,...['.identity','.summary','.contents','.products'].map(s=>{const el=document.querySelector(s);return [el.offsetTop,el.offsetWidth,el.scrollWidth]})]))
   await snap('0'+i)
 }
 if(!process.argv.includes('--shots')){
   await page.goto(url+'?current&capture#01')
   await check()
   await snap('01-current')
   await page.goto(url+'#01')
   const click=async(sel,txt)=>page.locator(sel).getByText(txt,{exact:true}).first().click()
   for(let i=1;i<=5;i++){
     await click('.tools','0'+i)
     await page.locator('.v'+i).waitFor()
     await check()
     const nav=['','.t-tabs','','.directory','.activity',''][i]
     for(const [j,label] of ['物流信息','售后信息'].entries()){
       if(nav) await click(nav,label)
       if(i===5) await click('.block:nth-child('+(j+2)+')','展开')
       await click('.records',j?'处理记录':'物流轨迹')
       await page.locator('.history').last().waitFor()
       if(i===1) await snap(j?'01-service':'01-shipment')
       await click('.records','收起')
     }
     await click('.identity','返回列表')
     await click('.page','查看详情')
     await click('.tools','当前订单')
     await page.locator('.simple').waitFor()
     await check()
     assert.equal(await page.locator('article').count(),0)
     assert.match(await page.locator('.identity').innerText(),/待确认/)
     await click('.tools','扩展示例')
     await page.locator('.detail:not(.simple)').waitFor()
   }
   for(const width of [1440,1280]){
     await page.setViewportSize({width,height:860})
     for(let i=1;i<=5;i++){
       await click('.tools','0'+i)
       await page.locator('.v'+i).waitFor()
       await check()
     }
   }
 }
 assert.deepEqual(errors,[])
 console.log(browser.version(),'OK')
}finally{await browser.close()}
