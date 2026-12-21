import {chromium} from 'playwright'
import assert from 'node:assert/strict'
const browser=await chromium.launch()
try{
 const page=await browser.newPage({viewport:{width:1745,height:860}})
 page.setDefaultTimeout(4500)
 const url=new URL('./review/index.html',import.meta.url).href
 await page.goto(url)
 for(const state of ['selected','base','custom']){
   await page.locator('[data-state="'+state+'"]').click()
   assert.equal(await page.locator('.zoom').count(),state==='base'?2:10)
   await page.evaluate(()=>Promise.all([...document.images].map(i=>i.decode())))
   await page.locator('.zoom').first().click()
   await page.locator('dialog[open] img').waitFor()
   await page.keyboard.press('Escape')
 }
 await page.locator('#v13 figure:first-child div a').click()
 await page.locator('.mode13 .stage.error').waitFor()
 await page.keyboard.press('Escape')
 await page.locator('.goods-title').getByText('订单记录').click()
 await page.getByText('物流记录',{exact:true}).first().click()
 await page.locator('.record').first().waitFor()
 assert.equal(await page.locator('.record').count(),3)
 await page.getByText('定位商品',{exact:true}).first().click()
 await page.locator('.mode13').waitFor()
 await page.goto(new URL('./review/preview.html?simple&selected#12',import.meta.url).href)
 await page.locator('.mode12').waitFor()
 await page.getByLabel('下一件').click()
 assert.equal(await page.locator('.stage').count(),1)
 await page.getByLabel('上一件').click()
 assert.equal(await page.locator('.stage').count(),2)
 await page.getByText('收起基本信息',{exact:true}).click()
 await page.locator('.folded').waitFor()
 await page.getByText('展开',{exact:true}).click()
 await page.locator('.funds').waitFor()
 console.log('Gallery, deep links, shipment lookup, product switching and collapse OK')
}finally{await browser.close()}
