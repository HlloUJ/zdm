import { chromium } from 'playwright'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
const review=new URL('./review/',import.meta.url)
const browser=await chromium.launch({headless:true})
const errors=[]
try{
  const context=await browser.newContext({viewport:{width:1600,height:1000},deviceScaleFactor:1,locale:'zh-CN',reducedMotion:'reduce'})
  await context.route(/^https?:/,route=>{console.error('禁止远程资源',route.request().url().slice(0,100));errors.push('远程资源 '+route.request().url().slice(0,100));return route.abort()})
  const page=await context.newPage()
  page.setDefaultTimeout(4000)
  page.on('pageerror',err=>{console.error(err.message.slice(0,180));errors.push(err.message.slice(0,180))})
  page.on('console',msg=>{if(msg.type()==='error'){console.error(msg.text().slice(0,190));errors.push(msg.text().slice(0,180))}})
  const url=new URL('index.html',review).href
  const by=(scope,txt)=>page.locator(scope).getByText(txt,{exact:true}).first()
  const click=async(scope,txt)=>by(scope,txt).click()
  const settle=async()=>{
    await page.evaluate(async()=>{await document.fonts.ready;await Promise.all(Array.from(document.images).map(el=>el.decode()))})
    await page.mouse.move(2,2)
    await page.waitForTimeout(320)
  }
  async function goto(id,clean=true){
    await page.goto(url+(clean?'?clean':'')+'#'+id)
    await page.locator('[data-view="'+id+'"] .goods').first().waitFor()
    await settle()
  }
  async function shot(name){
    await settle()
    await page.screenshot({animations:'disabled',path:fileURLToPath(new URL(name+'.png',review))})
  }
  const states=['01','02','03','04','05']
  const facts=[]
  for(const id of states){
    await goto(id)
    const info=await page.evaluate(()=>({
       width:document.documentElement.scrollWidth, height:document.documentElement.scrollHeight, cards:document.querySelectorAll('.goods').length,
       expanded:document.querySelectorAll('.location-block').length, matrixCells:document.querySelectorAll('.matrix-cell').length,
       scroll:[...document.querySelectorAll('main *')].filter(el=>el.clientWidth>5 && el.scrollWidth>el.clientWidth+3 && el.getClientRects().length &&
          getComputedStyle(el).overflowX!=='hidden').slice(0,8).map(el=>[el.className?.baseVal||el.className,el.clientWidth,el.scrollWidth])
    }))
    facts.push([id,info])
    console.log(id,JSON.stringify(info))
    await shot(id)
  }
  if(!process.argv.includes('--shots')){
    const metrics=async()=>page.locator('.equation dd').allTextContents()
    const check=async(s)=>{await page.getByText(s,{exact:false}).first().waitFor();assert.ok((await page.locator('body').innerText()).includes(s),'未找到 '+s)}
    const close=async()=>{await page.keyboard.press('Escape');await page.locator('.t-drawer:visible').first().waitFor({state:'hidden'})}
    await goto('01',false)
    assert.equal(await page.locator('.location-block').count(),4)
    await click('main','详情')
    await page.locator('.content-column').waitFor()
    assert.deepEqual((await metrics()).map(t=>parseInt(t)),[18,3,15])
    await click('.content-column','锁定明细')
    await check('XS2612260368')
    await shot('detail-locks')
    await click('.content-column','库存流水')
    await check('发货出库')
    await close()
    await page.locator('.filter-fields input').first().fill('P200406')
    await click('main','查询')
    await check('中央蜘蛛桌架')
    assert.equal(await page.locator('main .goods').count(),1)
    await page.locator('.filter-fields input').first().fill('没有这个规格')
    await click('main','查询')
    await check('没有匹配的规格')
    await click('main','重置')
    await click('main','制单')
    await click('.t-dialog','调拨')
    await check('调入地点')
    await click('.t-dialog','取消')
    await click('main','库存流水')
    await check('发货出库')
    await click('main','锁定明细')
    await check('订单锁定')
    await click('.review-bar','02 跨仓对比')
    await page.locator('.matrix-cell').first().waitFor()
    await click('.matrix-tools','锁定数量')
    assert.equal(await page.locator('.matrix-cell b').first().textContent(),'2')
    await click('.matrix-tools','库存数量')
    assert.equal(await page.locator('.matrix-cell b').first().textContent(),'10')
    await page.locator('.matrix-cell').first().click()
    await page.locator('.content-column').waitFor()
    assert.deepEqual((await metrics()).map(t=>parseInt(t)),[10,2,8])
    await close()
    await click('main','试算')
    await page.locator('.calculator').waitFor()
    await click('.review-bar','03 按地点查货')
    await click('.site-list','厦门五缘湾店')
    await check('负责人 陈珊')
    await click('.stock-panel','有锁定')
    assert.equal(await page.locator('.stock-panel .goods').count(),4)
    await click('.review-bar','04 配货试算')
    await page.locator('.calculator .trial-result').waitFor()
    await check('2 处可配齐 12 张')
    const input=page.locator('.trial-control input').first()
    await input.fill('20')
    await input.press('Enter')
    await check('还差 5 张')
    await shot('trial-gap')
    await click('.finder','选择')
    await check('未配齐部分仍需另行找货')
    await click('.review-bar','05 盘点差异')
    await page.locator('.case-list').waitFor()
    await check('涉及锁定订单')
    await click('main','标记待复盘')
    await check('撤销复盘标记')
    await click('.case-list','盘盈')
    await check('PD261226003')
    assert.equal(await page.locator('.case-item').count(),1)
    for(const width of [1366,960]){
      await page.setViewportSize({width,height:860})
      for(const id of states){
        await goto(id)
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'页面越界 '+id+' @'+width)
      }
    }
    assert.deepEqual(errors,[])
    assert.ok(facts.every(([,s])=>s.width<=1600))
    await writeFile(new URL('render.json',review),JSON.stringify({engine:'Chromium '+browser.version(),viewport:[1600,1000],pixelRatio:1,zoom:1,locale:'zh-CN',cases:states,otherWidths:[1366,960]},null,2)+'\n')
    console.log('OK · 5 screens, 2 detail captures, local interactions, 3 widths, 0 network requests')
  }
  assert.deepEqual(errors,[])
} finally {await browser.close()}
