import {chromium} from 'playwright'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
const out=new URL('./review/',import.meta.url)
const url=new URL('preview.html',out).href
const browser=await chromium.launch()
const errors=[]
const key=n=>String(n).padStart(2,'0')
try {
const page=await browser.newPage({viewport:{width:1745,height:860},locale:'zh-CN',deviceScaleFactor:1})
page.on('pageerror',e=>{console.log(e.message.slice(0,140));errors.push(e.message)})
page.setDefaultTimeout(3500)
async function stable(){
 await page.locator('.order').waitFor()
 await page.evaluate(async()=>{await document.fonts.ready;await Promise.all([...document.images].map(i=>i.decode()))})
 await page.mouse.move(1,1)
 await page.waitForTimeout(280)
}
async function snap(name,fullPage=true){
 await stable()
 await page.screenshot({path:fileURLToPath(new URL(name+'.png',out)),animations:'disabled',fullPage})
}
async function status(){
 return page.evaluate(()=>({
  count:[...document.querySelectorAll('.line')].filter(e=>e.getBoundingClientRect().bottom<=innerHeight).length,
  top:document.querySelector('.line').offsetTop,height:document.body.scrollHeight,
  overflow:[...document.querySelectorAll('.columns,.sheet,.order,.facts,.bar,.workspace,.line,.funds,.tools,.overview,.directory,.info-block')].filter(el=>el.scrollWidth>el.clientWidth+2).map(el=>el.className),
  blank:[...document.querySelectorAll('.order .t-icon')].filter(e=>!e.querySelector('path, use, g, circle, rect')).map(el=>el.getAttribute('class')).slice(0,4)
 }))
}
const click=async(selector,label)=>page.locator(selector).getByText(label,{exact:true}).first().click()
const variants=[6,7,8,9,10]
if(!process.argv.includes("--gallery")) for(const complex of [true,false]){
 for(const n of variants){
  await page.goto(url+'?capture'+(complex?'':'&simple')+'#'+key(n))
  await page.locator('.v'+n).waitFor()
  await snap(key(n)+(complex?'-complex':'-simple'))
  console.log(n,complex,JSON.stringify(await status()))
  assert.equal(await page.locator('.line').count(),complex?8:2)
 }
}
if(!process.argv.includes("--shots") && !process.argv.includes("--gallery")){
 await page.goto(url+'#06')
 for(const n of variants){
  await click('.tools',key(n))
  await page.locator('.v'+n).waitFor()
  await stable()
  await click('.collapse','收起基本信息')
  assert.equal(await page.locator('.funds').count(),0)
  await click('.collapse','展开')
  await click('.overview','延期 1 项')
  assert.equal(await page.locator('.line').count(),1)
  await click('.line','展开')
  await page.getByText('DZ26120101',{exact:true}).first().waitFor()
  if(n===6)await snap('06-delay')
  await click('.selection','清除筛选')
  await click('.overview','运输中 4 件')
  assert.equal(await page.locator('.line').count(),2)
  await click('.selection','清除筛选')
  await click('.workspace','物流记录')
  await page.locator('.event').first().waitFor()
  if(n===6)await snap("06-logistics")
  assert.equal(await page.locator('.event').count(),3)
  await click('.event','定位商品')
  assert.equal(await page.locator('.line').count(),2)
  await click('.selection','清除筛选')
  await click('.line:nth-child(2)','展开')
  assert.equal(await page.locator('.event').count(),4)
  if(n===6) await snap('06-open')
  await page.evaluate(()=>scrollTo(0,document.body.scrollHeight))
  await page.waitForTimeout(140)
  assert.ok(Math.abs((await page.locator('.bar').boundingBox()).y-64)<2)
  await click('.bar','更多操作')
  await page.getByText('复制开单',{exact:true}).first().click()
  await click('.popup','关闭')
  await page.evaluate(()=>scrollTo(0,0))
  await click('.tools','简单订单')
  await page.locator('.simple').waitFor()
  assert.equal(await page.locator('.hit').count(),1)
  assert.equal(await page.locator('.line').count(),2)
  await click('.workspace','操作记录')
  await page.locator('.event').first().waitFor()
  await click('.bar','返回列表')
  await click('.page','查看详情')
  await click('.tools','复杂订单')
  await page.locator('.order:not(.simple)').waitFor()
  console.log('checked',n)
 }
 for(const width of [1440,1280]){
  await page.setViewportSize({width,height:860})
  for(const n of variants){
   await click('.tools',key(n))
   await page.locator('.v'+n).waitFor()
   await stable()
   const state=await status()
   console.log(width,n,state.count,state.overflow)
   assert.deepEqual(state.overflow,[])
  }
 }
}

await page.goto(new URL('index.html',out).href)
assert.equal(await page.locator('.zoom img').count(),10)
await page.evaluate(()=>Promise.all([...document.images].map(i=>i.decode())))
await page.locator('.zoom').first().click()
await page.locator('dialog[open] img').waitFor()
await page.getByRole('button',{name:'关闭'}).click()
await page.setViewportSize({width:1745,height:860})
await page.locator('#v08 figure:nth-child(2) div a').click()
await page.locator('.v8.simple').waitFor()
await stable()
const gap=await page.evaluate(()=>document.querySelector('.workspace').getBoundingClientRect().top-document.querySelector('.overview').getBoundingClientRect().bottom)
console.log('08 simple gap',gap)
assert.ok(gap<20)
assert.deepEqual(errors,[])
console.log(browser.version(),'OK')
}finally{await browser.close()}
