import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const output=new URL('review/',import.meta.url)
const url=new URL('index.html',output).href
const browser=await chromium.launch({headless:true})
const page=await browser.newPage({locale:'zh-CN',viewport:{width:1425,height:860},reducedMotion:'reduce',deviceScaleFactor:1})
page.setDefaultTimeout(4000)
const errors=[]
page.on('pageerror',error=>{errors.push(error.message);console.error(error.message)})
await page.route(/^https?:/,route=>{errors.push(route.request().url());return route.abort()})
const dialog=page.locator('.zdm-admin-confirm-dialog:visible')
const routes=dialog.locator('.review-routes')
const summary=dialog.locator('.review-sites')
const site=name=>summary.locator('[data-site-name="'+name+'"]')
const clickTab=name=>dialog.locator('.review-tabs').getByText(name,{exact:true}).click()
const home='装点猫中心仓', warehouse='厦门周转仓', flagship='泉州旗舰店', factory='福建石材厂仓库'
async function measure(name) {
  await page.mouse.move(3,3)
  await page.evaluate(async()=>{
    await document.fonts.ready
    await Promise.all([...document.images].map(image=>image.decode()))
    await new Promise(resolve=>requestAnimationFrame(resolve))
    await Promise.allSettled(document.getAnimations().filter(a=>a.effect?.getTiming().iterations!==Infinity).map(a=>a.finished))
    await new Promise(resolve=>requestAnimationFrame(resolve))
  })
  const box=await dialog.boundingBox()
  const {height,width}=page.viewportSize()
  assert.ok(box.y>=47 && box.y+box.height<=height-47 && box.x>=0 && box.x+box.width<=width+1,JSON.stringify(box))
  const area=dialog.locator('.alloc-review-scroll:not([inert])')
  const [w,extra]=await area.evaluate(e=>[e.scrollWidth-e.clientWidth,e.scrollHeight-e.clientHeight])
  assert.ok(w<=1,'表格不应左右滚动')
  assert.equal(await dialog.locator('.t-pagination').count(),0)
  if (name) {
    const clip={x:Math.floor(box.x)-12,y:Math.floor(box.y)-12,width:Math.ceil(box.width)+24,height:Math.ceil(box.height)+24}
    await page.screenshot({path:fileURLToPath(new URL(name+'.png',output)),clip,animations:'disabled',caret:'hide'})
    console.log(name,Math.round(box.width),Math.round(box.height),'超出高度',extra)
  }
  return extra
}
try {
  await page.goto(url)
  await routes.waitFor()
  assert.equal(await dialog.locator('.sums strong').innerText(),'26')
  assert.deepEqual(await routes.locator('tbody').evaluateAll(groups=>groups.map(g=>g.dataset.check)),[home,flagship,factory])
  assert.deepEqual(await routes.locator('.route-amount').allInnerTexts(),['3','1','1','2','7','12'])
  assert.deepEqual(await routes.locator('.review-part > span').allInnerTexts(),['2','5','2','10'])
  assert.doesNotMatch(await routes.innerText(),/库存变化|可调拨/)
  assert.ok((await measure('details'))<=1)
  await clickTab('库存变化')
  await summary.waitFor()
  const rows=await summary.locator('tbody').evaluateAll(groups=>groups.map(g=>[g.dataset.siteName,...[...g.querySelectorAll('tr:first-child td')].slice(0,5).map(c=>c.innerText),...[...g.querySelectorAll('.alloc-review-change :is(span,b)')].map(c=>c.innerText)]))
  assert.deepEqual(rows,[
    [warehouse,'0','+10','—','10','0','0','10'],
    [flagship,'2','+1','-2','1','0','2','1'],
    ['厦门湖里店','0','+1','—','1','0','0','1'],
    [home,'8','+14','-5','17','2','6','15'],
    [factory,'25','—','-19','6','3','22','3']
  ])
  assert.deepEqual(await summary.locator('tfoot td:not(:last-child)').allInnerTexts(),['35','+26','-26','35','5'])
  assert.deepEqual(await summary.locator('tfoot .alloc-review-change span').allInnerTexts(),['30','30'])
  assert.deepEqual(await site(warehouse).locator('.review-flow b').allInnerTexts(),['3','7'])
  assert.ok((await measure('stock'))<=1)
  await site(warehouse).locator('button').click()
  assert.equal(await summary.locator('.route-breakdown:visible').count(),0)
  await clickTab('调拨明细')
  await routes.locator('[data-receiver="'+flagship+'"] a').click()
  assert.equal(await site(flagship).locator('button').getAttribute('aria-expanded'),'true')
  assert.deepEqual(await site(flagship).locator('.review-flow b').allInnerTexts(),['1','2'])
  await measure('both')
  await dialog.getByText('取消',{exact:true}).click()
  const edit=page.locator('.allocation-dialog:visible')
  const changed=edit.locator('[data-drop]:has([data-target="'+warehouse+'"]) input')
  assert.equal(await changed.inputValue(),'3')
  await changed.fill('2')
  await edit.getByRole('button',{name:'调拨',exact:true}).click()
  await routes.waitFor()
  assert.equal(await dialog.locator('.sums strong').innerText(),'25')
  await clickTab('库存变化')
  assert.equal(await site(warehouse).locator('[data-after]').innerText(),'9')
  await dialog.getByRole('button',{name:'确认调拨',exact:true}).click()
  await dialog.waitFor({state:'hidden'})
  assert.equal(await page.locator('[data-total="C100826"]').innerText(),'35')
  console.log('6 条调拨明细、5 处库存、展开收起、定位、修改后重算与调拨后总量通过')
  await page.goto(new URL('stock.html',output).href)
  await summary.waitFor()
  assert.equal(await summary.locator('[data-site-name]').count(),5)
  assert.deepEqual(await summary.locator('tfoot td:not(:last-child)').allInnerTexts(),['35','+26','-26','35','5'])
  await page.setViewportSize({width:1024,height:680})
  await page.goto(url+'?sample=confirm-scroll#finished/transfer-mixed')
  await routes.waitFor()
  assert.ok(await measure()>0)
  const area=dialog.locator('.alloc-review-scroll:not([inert])')
  assert.ok(await area.evaluate(e=>{
    const top=e.querySelector('thead').getBoundingClientRect().top
    e.scrollTop=e.scrollHeight
    return e.scrollTop>0 && getComputedStyle(e).scrollbarWidth==='none' && Math.abs(e.querySelector('thead').getBoundingClientRect().top-top)<1
  }))
  await clickTab('库存变化')
  await measure()
  assert.deepEqual(errors,[])
  console.log('长表滚动、隐藏滚动条、表头和弹窗边距、无外部请求通过')
} finally { await browser.close() }
