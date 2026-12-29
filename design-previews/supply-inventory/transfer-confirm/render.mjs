import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const output=new URL('review/',import.meta.url)
const incoming=process.argv.includes('--incoming')
const url=new URL(incoming?'incoming.html':'index.html',output).href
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
async function checkIncoming() {
  const table=dialog.locator('.incoming-review')
  const groups=table.locator('tbody')
  const group=name=>table.locator('[data-receiver="'+name+'"]')
  const stock=name=>group(name).locator('.stock-summary td').allInnerTexts()
  await table.waitFor()
  assert.equal(await dialog.locator('table').count(),1)
  assert.deepEqual(await table.locator('thead th').allInnerTexts(),['地点','原库存','调入','调出','实际入库','最终库存'])
  assert.equal(await dialog.locator('.t-tabs').count(),0)
  assert.deepEqual(await dialog.locator('.sums b,.sums strong').allInnerTexts(),['3','4','26'])
  assert.deepEqual(await dialog.locator('.sums > span').allInnerTexts(),['调出 3 处','调入 4 处','合计调拨 26'])
  assert.deepEqual(await groups.evaluateAll(nodes=>nodes.map(g=>g.dataset.receiver)),[warehouse,flagship,'厦门湖里店',home])
  assert.deepEqual(await groups.locator('.received strong').allInnerTexts(),['10','1','1','14'])
  assert.deepEqual(await stock(warehouse),['0','+10','—','10','10'])
  assert.deepEqual(await stock(flagship),['2','+1','−2','1','1'])
  assert.deepEqual(await stock('厦门湖里店'),['0','+1','—','1','1'])
  assert.deepEqual(await stock(home),['8','+14','−5','14','17'])
  const summaryChecks=await groups.evaluateAll(nodes=>nodes.map(g=>{
    const receipt=getComputedStyle(g.querySelector('.received strong'))
    const balance=getComputedStyle(g.querySelector('[data-after]'))
    return {
      site:g.dataset.receiver,rows:g.querySelectorAll('.stock-summary').length,cells:g.rows[0].cells.length,
      receipt:receipt.color,balance:balance.color,weight:Number(receipt.fontWeight),
      receiptSize:parseFloat(receipt.fontSize),balanceSize:parseFloat(balance.fontSize),
      routes:[...g.querySelectorAll('.route-amount')].reduce((n,el)=>n+Number(el.textContent),0),
      received:Number(g.querySelector('.received').textContent)
    }
  }))
  for (const row of summaryChecks) {
    assert.equal(row.rows,1,row.site)
    assert.equal(row.cells,6,row.site)
    assert.notEqual(row.receipt,row.balance,row.site)
    assert.ok(row.receiptSize>row.balanceSize && row.weight>=600,JSON.stringify(row))
    assert.equal(row.routes,row.received,row.site)
  }
  assert.equal(await table.locator('.route-breakdown:visible').count(),0)
  assert.ok((await measure('incoming'))<=1)
  const balances=await groups.locator('[data-after]').evaluateAll(nodes=>nodes.map(n=>n.getBoundingClientRect().right))
  assert.ok(Math.max(...balances)-Math.min(...balances)<1,'各行最终库存应对齐')
  const first=group(warehouse)
  const button=first.getByRole('button',{name:warehouse})
  await button.focus()
  await page.keyboard.press('Enter')
  assert.equal(await button.getAttribute('aria-expanded'),'true')
  assert.deepEqual(await first.locator('.route-amount:visible').allInnerTexts(),['3','7'])
  assert.equal(await table.locator('.route-breakdown:visible').count(),1)
  await first.locator('.route-amount').last().hover()
  const isHighlighted=rows=>rows.locator('th,td').evaluateAll(nodes=>nodes.every(n=>getComputedStyle(n).backgroundColor==='rgb(238, 238, 238)'))
  assert.ok(await isHighlighted(first))
  assert.ok(!(await isHighlighted(group(flagship))))
  assert.ok(await first.locator('tr+tr td,[data-source]+[data-source]').evaluateAll(nodes=>nodes.length===2 && nodes.every(n=>getComputedStyle(n).borderTopStyle==='dashed')))
  await button.click()
  assert.equal(await button.getAttribute('aria-expanded'),'false')
  assert.equal(await first.locator('.route-breakdown:visible').count(),0)
  for (const toggle of await groups.locator('.review-site').all()) await toggle.click()
  assert.deepEqual(await groups.locator('.route-amount:visible').allInnerTexts(),['3','7','1','1','2','12'])
  assert.deepEqual(await groups.locator('.part-amount:visible').allInnerTexts(),['2','5','2','10'])
  assert.deepEqual(await groups.locator('.provider:visible').allInnerTexts(),['福建石材厂','福建石材厂'])
  await measure()
  console.log('六列库存汇总、实际入库强调、四处调入、六条路线、购货明细、键盘展开及整组悬停通过')

  await dialog.getByRole('button',{name:'取消',exact:true}).click()
  const edit=page.locator('.allocation-dialog:visible')
  const changed=edit.locator('[data-drop]:has([data-target="'+warehouse+'"]) input')
  assert.equal(await changed.inputValue(),'3')
  await changed.fill('2')
  await edit.getByRole('button',{name:'调拨',exact:true}).click()
  await table.waitFor()
  assert.equal(await dialog.locator('.sums strong').innerText(),'25')
  assert.equal(await first.locator('.received').innerText(),'9')
  assert.equal(await table.locator('.route-breakdown:visible').count(),0)
  assert.deepEqual(await stock(warehouse),['0','+9','—','9','9'])
  assert.deepEqual(await stock(home),['8','+14','−4','14','18'])
  await dialog.getByRole('button',{name:'确认调拨',exact:true}).click()
  await dialog.waitFor({state:'hidden'})
  assert.equal(await page.locator('[data-total="C100826"]').innerText(),'35')
  await page.goto(url+'?sample=confirm-origin#finished/transfer-mixed')
  await table.waitFor()
  assert.deepEqual(await stock(warehouse),['6','+2','−2','2','6'])
  await page.goto(url+'?sample=confirm-exchange#finished/transfer-mixed')
  await table.waitFor()
  assert.deepEqual(await stock(flagship),['2','+1','−1','1','2'])
  assert.deepEqual(await stock(home),['8','+1','−1','1','8'])
  console.log('取消修改后重算、确认和两仓互调示例通过')
}

async function checkTabbed() {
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
}

try {
  await page.goto(url)
  if (incoming) await checkIncoming()
  else await checkTabbed()
  await page.setViewportSize({width:1024,height:680})
  await page.goto(url+'?sample=confirm-scroll#finished/transfer-mixed')
  await dialog.locator(incoming?'.incoming-review':'.review-routes').waitFor()
  assert.ok(await measure()>0)
  const area=dialog.locator('.alloc-review-scroll:not([inert])')
  assert.ok(await area.evaluate(e=>{
    const top=e.querySelector('thead').getBoundingClientRect().top
    e.scrollTop=e.scrollHeight
    return e.scrollTop>0 && getComputedStyle(e).scrollbarWidth==='none' && Math.abs(e.querySelector('thead').getBoundingClientRect().top-top)<1
  }))
  if (incoming) {
    assert.ok(await area.locator('.stock-summary').evaluateAll(rows=>rows.length>0 &&
      rows.every(row=>row.cells.length===6 && [...row.cells].every(n=>n.scrollWidth<=n.clientWidth+1))))
    await area.locator('.review-site').last().click()
    assert.equal(await area.locator('.route-breakdown:visible').count(),1)
  } else await clickTab('库存变化')
  await measure()
  assert.deepEqual(errors,[])
  console.log('长表滚动、隐藏滚动条、表头和弹窗边距、无外部请求通过')
} finally { await browser.close() }
