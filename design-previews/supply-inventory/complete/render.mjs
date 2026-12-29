import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright'

// Only the offline composition is opened. All requests to real services are blocked.
const output = new URL('review/', import.meta.url)
const url = new URL('index.html', output)
const browser = await chromium.launch({ headless: true })
const context = await browser.newContext({
  locale: 'zh-CN', viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, reducedMotion: 'reduce',
})
const errors = []
await context.route(/^https?:/i, route => {
  errors.push(route.request().url())
  return route.abort()
})
const page = await context.newPage()
page.setDefaultTimeout(5500)
page.on('pageerror', e => { errors.push(e.message); console.error(e.stack?.slice(0, 460)) })
page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 240)) })
const el = selector => page.locator(selector)
const numbers = async locator => (await locator.allInnerTexts()).map(Number)
const balances = async () => numbers(el('[data-balance]'))
const split = async () => numbers(el('[data-split]'))
async function ready() {
  await page.mouse.move(2, 2)
  await page.evaluate(async () => {
    const frame = () => new Promise(resolve => requestAnimationFrame(resolve))
    await document.fonts.ready
    await Promise.all([...document.images].map(image => image.decode()))
    await frame()
    await Promise.allSettled(document.getAnimations()
      .filter(a => a.playState === 'running' && a.effect?.getComputedTiming().iterations !== Infinity)
      .map(a => a.finished))
    await frame()
    await frame()
  })
}
const table = 'C100826', base = 'P200406'
const home = '装点猫中心仓', factory = '福建石材厂仓库'
const warehouse = '厦门周转仓', store = '厦门湖里店'
const receipt = el('.receipt-dialog:visible')
const issue = el('.list-issue-dialog:visible')
const transfer = el('.allocation-dialog:visible')
const review = el('.zdm-admin-confirm-dialog:visible').filter({ has: el('[data-review]') })
const change = el('.purchase-dialog:visible')
const actions = id => el('[data-actions="' + id + '"]')
const click = (root, name) => root.getByText(name, {exact:true}).click()
const submit = (root, name) => root.getByRole('button', {name, exact:true}).click()
const close = async (root, name) => {
  await submit(root, name)
  await root.waitFor({state:'hidden'})
}
const totals = id => numbers(el(['total','locked','available'].map(k=>'[data-'+k+'="'+id+'"]').join(',')))
const stock = (site, key) => numbers(el('[data-card="'+site+'"] [data-'+key+']'))
const incoming = transfer.locator('.alloc-incoming[data-layout="stack"]')
const newest = incoming.locator('[data-drop]').first().locator('input')

async function open(path = '', width = 1440, height = 900) {
  await page.goto('about:blank')
  await page.setViewportSize({width, height})
  await page.goto(url.href + path)
  await el('.stock-page').waitFor()
  await ready()
  assert.equal(await el('iframe,.preview-controls').count(), 0)
}
async function shot(name) {
  await ready()
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await page.screenshot({path:fileURLToPath(new URL(name+'.png', output)), animations:'disabled', caret:'hide'})
}
async function add(site) {
  const editor = el('.alloc-editor:visible')
  await transfer.locator('[data-add-target]').click()
  await click(editor.locator('[data-place]'), [warehouse,home].includes(site) ? '装点猫仓库' : '装点猫门店')
  await editor.locator('[data-site] input').click()
  await click(el('.t-select__list:visible'), site)
  await editor.locator('[data-address]').waitFor()
  await close(editor, '确认添加')
  await incoming.waitFor()
  assert.equal(await incoming.locator('[data-target]').first().getAttribute('data-target'), site)
}

// Exercise the same specification across list actions and detail tabs, without reloading.
async function integrated() {
  await open()
  const row = actions(table)
  const order = ['详情','入库','出库','调拨']
  assert.deepEqual(await row.locator('a').allInnerTexts(), order)
  assert.deepEqual(await totals(table), [35,5,30])
  for (const id of ['C100865','C100887']) {
    for (const op of ['issue','transfer']) {
      assert.equal(await actions(id).locator('[data-list-'+op+']').getAttribute('aria-disabled'), 'true')
    }
  }
  await shot('list')
  await click(row, '入库')
  await receipt.locator('[data-qty="paid"] input').fill('2')
  await close(receipt, '确认保存')
  assert.deepEqual(await totals(table), [37,5,32])

  await click(row, '出库')
  const qty = issue.locator('[data-source="0"] input')
  await qty.fill('9')
  assert.ok(await issue.getByRole('button',{name:'确认出库'}).isDisabled())
  await qty.fill('1')
  assert.equal(await qty.inputValue(),'1')
  await close(issue,'确认出库')
  assert.deepEqual(await totals(table), [36,5,31])
  console.log('成品现货入库 2、出库 1，列表总库存、锁定和可售为 36、5、31')

  await click(row, '调拨')
  await transfer.locator('.alloc-blank').waitFor()
  assert.equal(await transfer.locator('.option-meta').first().innerText(),'可调拨 7')
  await add(warehouse)
  await newest.first().fill('2')
  await add(store)
  await newest.first().fill('1')
  await transfer.locator('textarea').fill('分车装运')
  await transfer.locator('[data-origin="'+factory+'"]').click()
  assert.equal(await transfer.locator('textarea').inputValue(),'')
  await add(warehouse)
  await newest.first().fill('1')
  await newest.last().fill('1')
  await transfer.locator('textarea').fill('分开清点')
  assert.deepEqual(await numbers(transfer.locator('[data-summary] b,[data-summary] strong')), [2,2,4,1,5])
  await submit(transfer,'调拨')
  await review.waitFor()
  assert.deepEqual(await numbers(review.locator('.sums b,.sums strong')), [2,2,5])
  assert.equal(await review.locator('[data-check]').count(),2)
  assert.equal(await review.locator('[data-leg]').count(),4)
  assert.doesNotMatch(await review.innerText(),/备注|分车装运|分开清点/)
  await close(review,'确认调拨')
  assert.deepEqual(await totals(table), [36,5,31])
  await click(row,'详情')
  await el('[data-current="locations"]').waitFor()
  assert.deepEqual(await balances(), [36,5,31])
  assert.deepEqual(await stock(home,'site-total'), [6])
  assert.deepEqual(await stock(factory,'part-total'), [4,19])
  assert.deepEqual(await stock(warehouse,'part-total'), [3,1])
  assert.deepEqual(await stock(store,'site-total'), [1])
  console.log('两处调出、两处调入，合计 5 张。库存分布、购买状态、锁定数及总量一致')

  await el('[data-convert][data-source="3"]').click()
  await change.getByPlaceholder('请输入变更数量').fill('2')
  await close(change,'确认保存')
  assert.deepEqual(await split(),[18,18])
  assert.deepEqual(await balances(),[36,5,31])
  assert.deepEqual(await stock(factory,'part-total'),[6,17])
  await el('[data-section="orders"]').click()
  await el('[data-order-qty]').first().waitFor()
  assert.deepEqual(await numbers(el('[data-order-qty]')),[2,1,2])
  await el('[data-section="history"]').click()
  await el('[data-type]').first().waitFor()
  const history = await el('[data-type]').allInnerTexts()
  assert.deepEqual(history.slice(0,7),['购买变更','调拨','调拨','调拨','调拨','出库','入库'])
  await el('[data-back-to-list]').click()
  await row.waitFor()
  assert.deepEqual(await totals(table),[36,5,31])
  console.log('购买变更后库存分布、锁定订单、库存变动记录及返回列表通过')

  await page.getByText('配件库存管理',{exact:true}).first().click()
  const part = actions(base)
  await part.waitFor()
  assert.deepEqual(await part.locator('a').allInnerTexts(), order)
  assert.deepEqual(await totals(base),[80,12,68])
  for (const [name,panel] of [['入库',receipt],['出库',issue],['调拨',transfer]]) {
    await click(part,name)
    await close(panel,'取消')
  }
  await click(part,'详情')
  await el('[data-convert][data-source="0"]').click()
  await change.locator('[data-provider] input').waitFor()
  await close(change,'取消')
  await el('[data-back-to-list]').click()
  await part.waitFor()
  await page.getByText('成品现货库存管理',{exact:true}).first().click()
  await row.waitFor()
  assert.deepEqual(await totals(table),[36,5,31])
  await page.reload()
  await row.waitFor()
  assert.deepEqual(await totals(table),[35,5,30])
  console.log('配件各入口、切换商品类型、刷新还原模拟数据通过')
}

// Compare the complete preview and the standalone dialog at the same viewport.
async function compare(panel, name) {
  const box = await panel.boundingBox()
  const clip = {x:Math.floor(box.x)-12, y:Math.floor(box.y)-12,
    width:Math.ceil(box.width)+25, height:Math.ceil(box.height)+25}
  const current = await page.screenshot({clip, animations:'disabled', caret:'hide'})
  const standalone = await readFile(new URL('../list-transfer-multi/review/'+name+'.png', import.meta.url))
  console.log(name, '与独立调拨预览截图一致', current.equals(standalone))
}

async function views() {
  await open('#finished/299661244026/locations', 1745, 860)
  await shot('detail')
  await open('#finished/299661244026/change-3')
  await change.getByPlaceholder('请输入变更数量').fill('2')
  await change.locator('textarea').blur()
  await shot('purchase')
  await open('?sample=mixed#finished')
  await receipt.locator('[data-qty="paid"]').waitFor()
  await shot('receipt')
  await open('#finished/issue-mixed')
  assert.deepEqual(await issue.locator('[data-source] label').allInnerTexts(),['已购买出库','未购买出库'])
  await shot('issue')
  await open('#finished/transfer-mixed')
  await incoming.waitFor()
  assert.equal(await incoming.locator('[data-drop]').count(),2)
  await shot('transfer')
  await open('?sample=entry-origin#finished/transfer-mixed',1425,860)
  await incoming.waitFor()
  await compare(transfer,'entry-assigned')
  await submit(transfer,'调拨')
  await review.waitFor()
  await ready()
  assert.deepEqual(await numbers(review.locator('.sums b,.sums strong')),[2,3,5])
  const group = review.locator('tbody').first()
  await group.locator('[data-receiver]').last().hover()
  assert.ok(await group.locator('th,td').evaluateAll(cells =>
    cells.length > 1 && cells.every(cell => getComputedStyle(cell).backgroundColor === 'rgb(238, 238, 238)')))
  assert.ok(await review.locator('tbody tr+tr td').evaluateAll(cells =>
    cells.length > 0 && cells.every(cell => getComputedStyle(cell).borderTopStyle === 'dashed')))
  await close(review,'取消')
  assert.equal(await newest.first().inputValue(),'1')

  await open('?sample=confirm-origin#finished/transfer-mixed',1440,808)
  await review.waitFor()
  await group.locator('[data-receiver]').last().hover()
  await compare(review,'08-v16')
  await shot('confirm')
  await open('?sample=confirm-scroll#finished/transfer-mixed',1184,680)
  const area = review.locator('.alloc-review-scroll')
  const frame = await review.boundingBox()
  assert.equal(frame.y,48)
  assert.equal(frame.height,680-96)
  assert.equal(await review.locator('[data-leg]').count(),15)
  assert.equal(await review.locator('.t-pagination').count(),0)
  assert.ok(await area.evaluate(e=>getComputedStyle(e).scrollbarWidth==='none' && e.scrollHeight>e.clientHeight))
  await area.focus()
  await page.keyboard.press('End')
  await page.waitForFunction(()=>{
    const area=document.querySelector('.alloc-review-scroll')
    return area.scrollTop > 0 && area.scrollTop+area.clientHeight>=area.scrollHeight-1
  })
  await open('?variant=01&layout=table#parts/transfer-mixed')
  await incoming.waitFor()
  await close(transfer,'取消')
  await click(actions(base),'入库')
  await receipt.locator('[data-qty="paid"]').waitFor()
  console.log('确认稿分组、悬停浅灰、组内虚线、长表无滚动条及历史对比参数隔离通过')
}

async function checkCards(...values) {
  assert.deepEqual(await transfer.locator('[data-assigned] > span:last-child').allInnerTexts(), values)
  assert.equal(await incoming.locator('.alloc-max,[id$="-max"]').count(),0)
  assert.doesNotMatch(await transfer.locator('.alloc-destinations').innerText(),/（可调拨数）/)
  assert.ok(await incoming.locator('[data-balance] input').evaluateAll(inputs=>inputs.every(input=>{
    const description = document.getElementById(input.getAttribute('aria-describedby'))
    return description?.dataset.assigned===input.closest('[data-balance]').dataset.balance
  })))
}

async function singleDestination() {
  await open('#finished/transfer',1425,860)
  const origin = name => transfer.locator('[data-origin="'+name+'"]').click()
  await checkCards('0 / 6')
  await origin('泉州旗舰店')
  await checkCards('0 / 2')
  await add(warehouse)
  await checkCards('0 / 2')
  await newest.first().fill('1')
  await checkCards('1 / 2')
  await origin(factory)
  await checkCards('0 / 4','0 / 18')
  await add(home)
  await newest.first().fill('1')
  await checkCards('1 / 4','0 / 18')
  await newest.last().fill('1')
  await checkCards('1 / 4','1 / 18')
  await origin('泉州旗舰店')
  await checkCards('1 / 2')
  await origin(factory)
  await checkCards('1 / 4','1 / 18')
  await shot('transfer-single')
  await submit(transfer,'移除'+home)
  await checkCards('0 / 4','0 / 18')
  console.log('未添加、单个位置、切换与移除后每块库存始终显示累计调拨，数量框无后缀')
}

// The two sources in the annotated example both receive stock in the same batch.
async function checkAvailableTransfer() {
  const flagship = '泉州旗舰店'
  await open('#finished/transfer',1745,860)
  for (const [site,amount] of [[warehouse,'1'],[flagship,'2'],[store,'3']]) {
    await add(site)
    await newest.first().fill(amount)
  }
  await transfer.locator('[data-origin="'+flagship+'"]').click()
  await add(home)
  await newest.first().fill('2')
  await submit(transfer,'调拨')
  await review.waitFor()
  assert.deepEqual(await numbers(review.locator('.sums b,.sums strong')),[2,4,8])
  assert.match(await review.locator('.sums').innerText(),/合计调拨\s*8\s*张/)
  assert.deepEqual(await review.locator('.alloc-blue').allInnerTexts(),['-6 张','-2 张'])
  const source = review.locator('.alloc-review-balance')
  assert.deepEqual(await source.evaluateAll(nodes=>nodes.map(n=>n.textContent.trim().replace(/\s+/g,' '))),['可调拨 6 2','可调拨 2 2'])
  assert.equal(await source.locator('[aria-label="变为"]').count(),2)
  assert.deepEqual(await review.locator('td.num:not([rowspan])').allInnerTexts(),['1','2','3','2'])
  assert.deepEqual(await review.locator('.alloc-review-change :is(span,b)').allInnerTexts(),['0','1','2','2','0','3','8','4'])
  assert.ok(await review.locator('td.num').evaluateAll(cells=>cells.every(c=>!c.innerText.includes('张'))))
  await shot('confirm-available')
  await close(review,'确认调拨')
  await click(actions(table),'调拨')
  assert.equal(await transfer.locator('[data-origin="'+home+'"] .option-meta').innerText(),'可调拨 2')
  assert.equal(await transfer.locator('[data-origin="'+flagship+'"] .option-meta').innerText(),'可调拨 2')
  console.log('双向调拨 8 张，中心仓可调拨 6 → 2，泉州旗舰店 2 → 2，与模拟调拨后再次打开一致')
}

async function checkOrigins(singleLine) {
  const width=page.viewportSize().width
  const gap=width<=991?16:48
  const box=await transfer.boundingBox()
  assert.ok(box.x>=gap-1 && box.x+box.width<=width-gap+1,JSON.stringify({width,box}))
  assert.equal(await transfer.locator('[data-origin][title], [data-origin] [title]').count(),0)
  const rows=await transfer.locator('[data-origin]').evaluateAll(nodes=>nodes.map(button=>{
    const name=button.querySelector('.option-title > span')
    const status=button.querySelector('.alloc-status')
    const lines=el=>Math.round(el.getBoundingClientRect().height/parseFloat(getComputedStyle(el).lineHeight))
    return {
      name:name.textContent, complete:name.textContent===button.dataset.origin && getComputedStyle(name).textOverflow!=='ellipsis' &&
        name.scrollWidth<=name.clientWidth+1 && button.scrollWidth<=button.clientWidth+1,
      lines:lines(name), statusLines:lines(status),
      separate:name.getBoundingClientRect().right<=status.getBoundingClientRect().left
    }
  }))
  assert.ok(rows.length && rows.every(r=>r.complete && r.separate && r.statusLines<=1 && (!singleLine || r.lines===1)),
    JSON.stringify({width,rows}))
}

// The last increase, not the order of the destination cards, identifies the field to correct.
async function allocationLimits() {
  const move = transfer.getByRole('button',{name:'调拨',exact:true})
  const origin = name => transfer.locator('[data-origin="'+name+'"]').click()
  const drops = incoming.locator('[data-drop]')
  const field = (index,line='0') => drops.nth(index).locator('[data-balance="'+line+'"] input')
  const message = incoming.locator('.alloc-amount .error,.alloc-amount [role="alert"]')
  const invalid = incoming.locator('input[aria-invalid="true"]')
  const used = key => transfer.locator('[data-assigned="'+key+'"] b').innerText()
  async function checkError(input, amount, limit) {
    assert.equal(await invalid.count(),1)
    assert.equal(await input.getAttribute('aria-invalid'),'true')
    assert.equal(await message.count(),0)
    assert.doesNotMatch(await incoming.innerText(),/合计调拨|超出/)
    const assigned = transfer.locator('#'+await input.getAttribute('aria-describedby'))
    assert.equal(await assigned.locator('> span:last-child').innerText(),amount+' / '+limit)
    assert.equal(await assigned.locator('.over-limit').innerText(),String(amount))
    assert.equal(await transfer.locator('[data-origin][aria-current] .alloc-error').innerText(),'数量超限')
    assert.ok(await move.isDisabled())
  }
  await page.setViewportSize({width:1440,height:860})
  await page.goto(new URL('overflow.html',output).href)
  await page.waitForURL(url.href+'?sample=overflow#finished/transfer-mixed')
  await incoming.waitFor()
  await checkError(field(0),7,6)
  await checkCards('7 / 6')
  assert.deepEqual(await numbers(incoming.locator('.alloc-subtotal b')),[3,4])
  assert.deepEqual(await numbers(transfer.locator('[data-summary] b,[data-summary] strong')),[1,2,7,0,7])
  await shot('transfer-overflow')
  await field(1).fill('3')
  assert.equal(await used(0),'6')
  assert.ok(await move.isEnabled())
  assert.equal(await message.count(),0)
  await field(0).fill('1')
  await field(1).fill('1')
  assert.equal(await used(0),'2')
  await checkCards('2 / 6')
  await field(0).fill('4')
  await field(1).fill('5')
  await checkError(field(1),9,6)
  await field(0).fill('3')
  await checkError(field(1),8,6)
  await origin(factory)
  assert.ok(await move.isDisabled())
  assert.equal(await invalid.count(),0)
  await origin(home)
  await checkError(field(1),8,6)
  await field(1).hover()
  await incoming.locator('[data-invalid] .t-input__suffix-clear').click()
  assert.equal(await field(1).inputValue(),'')
  assert.equal(await message.count(),0)
  assert.equal(await used(0),'3')
  await field(0).fill('6')
  await field(1).fill('1')
  await checkError(field(1),7,6)
  await submit(transfer,'移除泉州旗舰店')
  assert.equal(await message.count(),0)
  assert.ok(await move.isEnabled())
  await submit(transfer,'调拨')
  await review.waitFor()
  assert.deepEqual(await numbers(review.locator('.sums b,.sums strong')),[1,1,6])

  await open('#finished/transfer-mixed',1745,860)
  const width = (await transfer.boundingBox()).width
  await field(0,'2').fill('3')
  await checkError(field(0,'2'),5,4)
  await transfer.locator('[data-origin="'+factory+'"] .option-title').hover()
  assert.equal((await transfer.boundingBox()).width,width)
  await checkOrigins(true)
  await shot('transfer-origin')
  await page.setViewportSize({width:1184,height:808})
  assert.equal(await used(3),'5')
  await field(1,'3').fill('16')
  assert.equal(await invalid.count(),2)
  assert.equal(await message.count(),0)
  await checkCards('5 / 4','19 / 18')
  await checkOrigins(true)
  await field(0,'2').fill('2')
  await checkError(field(1,'3'),19,18)
  await field(0,'3').fill('2')
  assert.equal(await used(3),'18')
  assert.equal(await invalid.count(),0)
  assert.ok(await move.isEnabled())
  console.log('多处共用上限、正反输入、超限定位、减少、清空、切换、移除和已购未购独立校验通过')
  await open('?sample=entry-origin#finished/transfer-mixed',1745,860)
  await checkOrigins(true)
  assert.ok((await transfer.boundingBox()).width>width,'有更长的调出位置名称时弹框应随内容加宽')
  for(const w of [1184,1024,991]){
    await page.setViewportSize({width:w,height:860})
    await checkOrigins(false)
  }
  console.log('调出位置显示全名、悬停不显示地址、警示不换行、弹框自适应与左右边距通过')
}

try {
  await singleDestination()
  await allocationLimits()
  await checkAvailableTransfer()
  await integrated()
  await views()
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
