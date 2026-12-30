import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright'
import { checkTotals, exampleGroups, transitGroups, exchangeGroups } from '../transfer-confirm/checkGroups.mjs'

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
const sourceGroup = name => review.locator('.shipment-list [data-source="'+name+'"]')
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
async function checkGroups(dialog,expected) {
  const list=dialog.locator('.shipment-list')
  await list.waitFor()
  assert.equal(await dialog.locator('table').count(),0)
  assert.deepEqual(await list.locator('.shipment-head span').allInnerTexts(),['调出地点','调入地点及数量'])
  assert.doesNotMatch(await list.innerText(),/库存变化|原库存|调入后|最终库存|购买状态|已购买|未购买|供货方|备注|张|套/)
  assert.equal(await list.locator('button').count(),0)
  const groups=await list.locator('[data-source]').evaluateAll(nodes=>nodes.map(node=>({
    name:node.dataset.source, total:Number(node.querySelector('[data-out]').innerText),
    receivers:[...node.querySelectorAll('[data-in]')].map(dest=>[dest.dataset.in,Number(dest.querySelector('[data-amount]').innerText)]),
  })))
  await checkTotals(dialog,groups,expected)
}

async function checkStorage(root,organisation,site) {
  const fields=root.locator('.alloc-storage')
  assert.deepEqual(await fields.locator(':scope > span').allInnerTexts(),[site,organisation])
  const visual=await fields.evaluate(group=>{
    const name=group.querySelector('.storage-site')
    const owner=group.querySelector('.storage-supplier')
    const rect=node=>node.getBoundingClientRect()
    const place=getComputedStyle(name), secondary=getComputedStyle(owner)
    return {
      position:rect(owner).top>=rect(name).bottom,
      aligned:Math.abs(rect(owner).left-rect(name).left)<1,
      colors:place.color===getComputedStyle(group).color && place.color!==secondary.color,
      sizes:parseFloat(place.fontSize)>parseFloat(secondary.fontSize),
      fullLine:rect(name).height<=parseFloat(place.lineHeight)+1 && rect(owner).height<=parseFloat(secondary.lineHeight)+1,
      fits:[group,...group.children].every(el=>el.scrollWidth<=el.clientWidth+1 && el.scrollHeight<=el.clientHeight+1),
    }
  })
  assert.deepEqual(visual,{position:true,aligned:true,colors:true,sizes:true,fullLine:true,fits:true})
}

const editor=el('.target-dialog:visible')
const candidate=site=>editor.locator('[data-site="'+site+'"]')
const tab=name=>editor.getByRole('tab',{name,exact:true})
const openPicker=()=>transfer.locator('[data-add-target]').click()

async function add(site,organisation,category=organisation ? '外部供应商' : [warehouse,home].includes(site) ? '平台仓库' : '合伙人门店') {
  await openPicker()
  await tab(category).click()
  const option=candidate(site)
  if(organisation) assert.equal(await option.locator('.option-unit').innerText(),organisation)
  const address=await option.locator('.option-address').innerText()
  assert.ok(address)
  await option.click()
  assert.equal(await editor.locator('[data-picked] .picked-address').innerText(),address)
  await close(editor, '确认选择')
  await incoming.waitFor()
  const card=incoming.locator('[data-drop]').first()
  assert.equal(await card.locator('.site-address').innerText(),address)
  if (organisation) {
    await checkStorage(card.locator('.alloc-strong'),organisation,site)
    const label=category==='外部供应商' ? '供应商 '+organisation+'，货物存放地 '+site : organisation+' · '+site
    assert.equal(await card.getAttribute('aria-label'),label)
  } else {
    assert.equal(await card.locator('.alloc-strong').innerText(),site)
    assert.equal(await card.getAttribute('aria-label'),site)
    assert.equal(await card.locator('[data-target]').getAttribute('data-target'),site)
  }
}

async function supplierLocations() {
  const supplier='福建石材厂'
  const other='水头成品库'
  const title=transfer.locator('.alloc-origin .entry-name h3')
  const address='福建省泉州市南安市水头镇海禾石材园 6 号库'
  await open('#finished/transfer',1745,860)
  assert.equal(await title.innerText(),home)
  await add(factory,supplier)
  assert.equal(await incoming.locator('.site-address').innerText(),address)
  assert.equal(await incoming.locator('[data-target]').getAttribute('data-target'),factory)
  assert.equal(await incoming.getByRole('button',{name:'移除供应商 '+supplier+'，货物存放地 '+factory}).count(),1)
  await newest.first().blur()
  await shot('transfer-supplier-target')
  await newest.first().fill('1')
  await transfer.locator('[data-origin="'+factory+'"]').click()
  await checkStorage(title,supplier,factory)
  assert.equal(await transfer.locator('.alloc-origin .site-address span').innerText(),address)
  await add(other,supplier)
  await newest.first().blur()
  await shot('transfer-supplier-origin')
  for (const width of [1745,1024]) {
    await page.setViewportSize({width,height:860})
    await ready()
    await checkStorage(title,supplier,factory)
    await checkStorage(incoming,supplier,other)
    assert.ok(await transfer.locator('.alloc-origin-title, .alloc-identity .alloc-strong').evaluateAll(nodes=>
      nodes.length===2 && nodes.every(n=>n.scrollWidth<=n.clientWidth+1 && n.scrollHeight<=n.clientHeight+1)))
  }
  await newest.first().fill('1')
  await submit(transfer,'调拨')
  await review.waitFor()
  await checkGroups(review,[[home,1,[[factory,1]]],[factory,1,[[supplier+' · '+other,1]]]])
  for (const width of [1024,1745]) {
    await page.setViewportSize({width,height:860})
    await ready()
    await checkStorage(sourceGroup(home).locator('[data-in]'),supplier,factory)
    await checkStorage(sourceGroup(factory).locator('[data-in]'),supplier,other)
    await checkStorage(sourceGroup(factory).locator('.shipment-origin'),supplier,factory)
    assert.ok(await review.locator('.alloc-review-scroll').evaluate(el=>el.scrollWidth<=el.clientWidth+1))
  }
  await shot('confirm-supplier')
  await close(review,'确认调拨')
  await click(actions(table),'调拨')
  await transfer.locator('[data-origin="'+factory+'"]').click()
  await checkStorage(title,supplier,factory)
  assert.equal(await transfer.locator('[data-origin]').count(),4)
  console.log('调出详情、调入卡片和确认表均突出存放地，供应商在下方，同一供应商不同仓库独立计数')

  await open('#finished/transfer',1745,860)
  await transfer.locator('[data-origin="'+factory+'"]').click()
  await add('泉州旗舰店')
  await newest.first().fill('1')
  await newest.last().fill('1')
  await submit(transfer,'调拨')
  await checkGroups(review,[[factory,2,[['泉州旗舰店',2]]]])
  await shot('confirm-single')
}

async function allocationExample() {
  const flagship='泉州旗舰店', tenant='悦居家居', supplier='福建石材厂'
  await open('#finished/transfer',1745,860)
  for (const site of [warehouse,flagship]) {
    await add(site)
    await newest.first().fill('1')
  }
  await transfer.locator('[data-origin="'+flagship+'"]').click()
  await add('水头成品库',supplier)
  await newest.first().fill('1')
  await add('泉州东海店',tenant,'合伙人门店')
  assert.deepEqual(await incoming.locator('.storage-site').allInnerTexts(),['泉州东海店','水头成品库'])
  assert.deepEqual(await incoming.locator('.storage-supplier').allInnerTexts(),[tenant,supplier])
  assert.equal(await incoming.locator('.alloc-strong[title]').count(),0)
  assert.ok(await incoming.evaluate(list=>list.scrollHeight<=list.clientHeight+1))
  await shot('transfer-partners')
  await submit(transfer,'移除悦居家居 · 泉州东海店')
  await transfer.locator('[data-origin="'+factory+'"]').click()
  for (const site of [warehouse,home]) {
    await add(site)
    await newest.first().fill('1')
    await newest.last().fill('1')
  }
  await submit(transfer,'调拨')
  await checkGroups(review,[
    [home,2,[[warehouse,1],[flagship,1]]],
    [flagship,1,[[supplier+' · 水头成品库',1]]],
    [factory,4,[[warehouse,2],[home,2]]],
  ])
  await shot('confirm-allocation')
  console.log('供应商和租户的调入卡片均以存放地为主，3 处调出、4 处调入的 7 件分配核对通过')
  await checkTransferReady()
}

// Five destinations at the selected origin, seven distinct destinations in the batch.
async function checkTransferReady() {
  const flagship='泉州旗舰店'
  const origin=name=>transfer.locator('[data-origin="'+name+'"]')
  const move=transfer.getByRole('button',{name:'调拨',exact:true})
  const expected=[
    [home,5,[[warehouse,1],[flagship,1],[store,1],[factory,1],['悦居家居 · 晋江万达店',1]]],
    [flagship,2,[['福建石材厂 · 水头成品库',1],[home,1]]],
    [factory,4,[[warehouse,2],[home,2]]],
  ]
  const valid=async()=>{
    assert.deepEqual(await numbers(transfer.locator('[data-summary] b,[data-summary] strong')),[3,7,9,2,11])
    assert.deepEqual(await transfer.locator('.option-amount').allInnerTexts(),['-5','-2','-4'])
    assert.equal(await transfer.locator('[data-empty], [data-invalid], .alloc-error').count(),0)
    assert.ok(await move.isEnabled(),'有效调拨 5+2+4 应可进入确认')
    await move.click()
    await checkGroups(review,expected)
  }

  // Continue from the seven-unit example, then correct a previously empty quantity.
  await close(review,'取消')
  await origin(flagship).click()
  await add(home)
  await newest.first().fill('1')
  await origin(home).click()
  await add(store)
  await newest.first().fill('1')
  await add(factory,'福建石材厂')
  await newest.first().fill('1')
  await add('晋江万达店','悦居家居','合伙人门店')
  await move.click()
  assert.ok(await move.isDisabled())
  await newest.first().fill('1')
  await checkCards('5 / 6')
  assert.ok(await move.isEnabled())
  const warning=el('.t-message:visible').filter({hasText:'请填写调拨数量'})
  await warning.waitFor({state:'hidden'})
  await shot('transfer-ready')
  await valid()
  await close(review,'取消')
  console.log('3 处调出、7 处调入、已购买 9、未购买 2，补填后可进入确认')

  // A different source can still have a pending destination with no quantity.
  await origin(flagship).click()
  await add('泉州东海店','悦居家居','合伙人门店')
  await origin(home).click()
  await move.click()
  await transfer.locator('[data-empty]').waitFor()
  await origin(home).click()
  await checkCards('5 / 6')
  assert.deepEqual(await numbers(transfer.locator('[data-summary] b,[data-summary] strong')),[3,7,9,2,11])
  assert.ok(await move.isDisabled())
  assert.deepEqual(await origin(flagship).locator('.alloc-error').allInnerTexts(),['待填数量'],'切换后应标明哪一处调出位置漏填了数量')
  await warning.waitFor({state:'hidden'})
  await shot('transfer-pending')
  await origin(flagship).click()
  assert.equal(await incoming.locator('[data-empty] input:focus').count(),1)
  await submit(transfer,'移除悦居家居 · 泉州东海店')
  await valid()
  await close(review,'取消')

  // A pending destination below the fold must be reachable from the source list.
  await origin(home).click()
  const older=incoming.locator('[data-drop]').last().locator('input')
  await older.fill('')
  await move.click()
  await origin(factory).click()
  await origin(home).click()
  await ready()
  assert.ok(await older.evaluate(input=>{
    const row=input.getBoundingClientRect(), list=input.closest('.alloc-incoming').getBoundingClientRect()
    return document.activeElement===input && row.top>=list.top && row.bottom<=list.bottom
  }))
  await older.fill('1')
  await valid()
  await close(review,'确认调拨')
  assert.deepEqual(await totals(table),[35,5,30])
  await click(actions(table),'详情')
  await el('[data-current="locations"]').waitFor()
  for (const [site,quantity] of [[home,6],[flagship,1],[factory,22],[warehouse,3],[store,1]]) {
    assert.deepEqual(await stock(site,'site-total'),[quantity])
  }
  console.log('跨位置和长列表漏填均可定位，补齐或移除后恢复，确认 11 张后模拟库存合计仍为 35')
}

async function checkErrorButtons() {
  await open('#finished',1745,860)
  const row = actions(table)
  for (const [action,panel,button,field] of [
    ['入库',receipt,'确认保存','[data-qty="paid"] input'],
    ['出库',issue,'确认出库','[data-source] input'],
  ]) {
    await click(row,action)
    const confirm = panel.getByRole('button',{name:button,exact:true})
    const note = panel.locator('textarea')
    const quantity = panel.locator(field).first()
    const select = name => panel.locator('[data-location="'+name+'"]').click()
    await note.fill('111')
    await panel.getByText('请至少填写一项'+action+'数量',{exact:true}).waitFor()
    assert.ok(await confirm.isDisabled(),action+'只填备注后出现提示，应禁用主按钮')
    assert.ok(await panel.getByRole('button',{name:'取消',exact:true}).isEnabled())
    if (action==='入库') await shot('receipt-error')
    await note.fill('   ')
    assert.ok(await confirm.isEnabled())
    await note.fill('111')
    await select('泉州旗舰店')
    await quantity.fill('1')
    assert.ok(await confirm.isDisabled(),action+'其他地点有错时不能提交')
    await select(home)
    await quantity.fill('1')
    assert.ok(await confirm.isEnabled())
    await quantity.fill('')
    assert.ok(await confirm.isDisabled())
    await close(panel,'取消')

    await click(row,action)
    await submit(panel,button)
    await panel.getByText('请至少填写一处'+action+'数量',{exact:true}).waitFor()
    assert.ok(await confirm.isDisabled())
    await quantity.fill('1')
    assert.ok(await confirm.isEnabled())
    if (action==='入库') {
      const unpaid = receipt.locator('[data-qty="unpaid"] input')
      await unpaid.fill('2')
      await receipt.locator('.provider-feedback .error').waitFor()
      assert.ok(await confirm.isDisabled())
      await unpaid.fill('')
      assert.ok(await confirm.isEnabled())
    }
    await close(panel,'取消')
  }

  await click(row,'调拨')
  const move = transfer.getByRole('button',{name:'调拨',exact:true})
  await move.click()
  await el('.t-message:visible').filter({hasText:'请添加调入地点'}).waitFor()
  assert.ok(await move.isDisabled())
  await add(warehouse)
  await move.click()
  await transfer.getByText('请至少填写一项数量',{exact:true}).waitFor()
  assert.ok(await move.isDisabled())
  await newest.first().fill('1')
  assert.ok(await move.isEnabled())
  await close(transfer,'取消')
  assert.deepEqual(await totals(table),[35,5,30])
  console.log('仅填备注、切换地点、空单、缺供应商和缺调拨数量时禁用主按钮，纠正恢复，取消不改库存')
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
  await checkGroups(review,[[home,3,[[warehouse,2],[store,1]]],[factory,2,[[warehouse,2]]]])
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
  await click(part,'出库')
  await issue.locator('[data-source="0"] input').fill('1')
  await close(issue,'确认出库')
  assert.deepEqual(await totals(base),[79,12,67])
  await click(part,'调拨')
  await add(warehouse)
  await newest.first().fill('2')
  await submit(transfer,'调拨')
  await review.waitFor()
  await checkGroups(review,[[home,2,[[warehouse,2]]]])
  assert.equal(await review.locator('.sums > span').last().innerText(),'合计调拨 2')
  await close(review,'确认调拨')
  assert.deepEqual(await totals(base),[79,12,67])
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
async function compare(panel, file, padding, edge=12) {
  const box = await panel.boundingBox()
  const clip = {x:Math.floor(box.x)-edge, y:Math.floor(box.y)-edge,
    width:Math.ceil(box.width)+padding, height:Math.ceil(box.height)+padding}
  const current = await page.screenshot({clip, animations:'disabled', caret:'hide'})
  const standalone = await readFile(new URL(file, import.meta.url))
  assert.ok(current.equals(standalone),file+' 与完整稿的弹框不一致')
  console.log(file, '与完整稿的弹框一致')
}

const missing='泉州备货仓'
const noAddress='暂未登记地址'
async function selectWithoutAddress(){
  const item=candidate(missing)
  const button=item.locator('.option-site')
  assert.equal(await item.locator('.option-address').innerText(),noAddress)
  assert.equal(await button.getAttribute('aria-haspopup'),null)
  await item.click()
  assert.equal(await button.getAttribute('aria-pressed'),'true')
  assert.equal(await editor.locator('[data-picked="'+missing+'"] .picked-address').innerText(),noAddress)
  assert.equal(await el('.site-address-dialog,.edit-site-address').count(),0)
  assert.doesNotMatch(await editor.innerText(),/补充详细地址|修改详细地址|其他地址/)
}

async function receiptPicker() {
  const names=()=>receipt.locator('[data-location]').evaluateAll(nodes=>nodes.map(n=>n.dataset.location))
  const choose=name=>receipt.locator('[data-location="'+name+'"]').click()
  const addSites=async()=>{
    await receipt.locator('[data-add-site]').click()
    await editor.locator('[data-plan="05"]').waitFor()
  }
  const tabs=()=>editor.locator('[role="tab"]').allTextContents()
  const paid=receipt.locator('[data-qty="paid"] input')
  const note=receipt.locator('textarea')
  const search=editor.locator('.site-search input')
  const initial=[home,'泉州旗舰店',factory]
  await page.setViewportSize({width:1745,height:860})
  await page.goto(new URL('receipt-picker.html',output).href)
  await editor.locator('[data-plan="05"]').waitFor()
  await ready()
  assert.equal((await editor.locator('.t-dialog__header-content').innerText()).trim(),'选择存储地点')
  assert.doesNotMatch(await editor.innerText(),/调入|调出/)
  assert.ok(await editor.getByRole('button',{name:'确认选择',exact:true}).isDisabled())
  assert.deepEqual(await tabs(),['全部14','平台仓库2','合伙人门店5','内部供应商2','外部供应商5'])
  for(const site of initial) assert.equal(await candidate(site).count(),0)
  for(const [query,count] of [['南安石业',0],['森木家具',2],['福建石材厂',1]]) {
    await search.fill(query)
    assert.equal(await editor.locator('[data-site]').count(),count)
  }
  await candidate('水头成品库').click()
  await close(editor,'取消')
  assert.deepEqual(await names(),initial)
  await paid.fill('2')
  await note.fill('分区摆放')
  await addSites()
  const sites=[['平台仓库',warehouse],['合伙人门店','晋江万达店'],['内部供应商','南安成品仓'],['外部供应商','水头成品库']]
  for(const [category,site] of sites) {
    await tab(category).click()
    await candidate(site).click()
  }
  await tab('全部').click()
  assert.deepEqual(await editor.locator('[data-picked] strong').allInnerTexts(),sites.map(([,name])=>name).reverse())
  await shot('receipt-picker')
  await close(editor,'确认选择')
  const added=['福建石材厂 · 水头成品库','森木家具 · 南安成品仓','悦居家居 · 晋江万达店',warehouse]
  assert.deepEqual(await names(),[...added,...initial])
  assert.equal(await receipt.locator('[data-active-site]').getAttribute('data-active-site'),added[0])
  assert.equal(await paid.inputValue(),'')
  assert.equal(await receipt.locator('[data-count]').innerText(),'1')
  await paid.fill('1')
  await addSites()
  assert.deepEqual(await tabs(),['全部10','平台仓库1','合伙人门店4','内部供应商1','外部供应商4'])
  for(const [,name] of sites) assert.equal(await candidate(name).count(),0)
  await selectWithoutAddress()
  await close(editor,'确认选择')
  assert.equal(await receipt.locator('.site-address span').innerText(),noAddress)
  await receipt.locator('[data-remove-site]').click()
  await addSites()
  assert.equal(await candidate(missing).locator('.option-address').innerText(),noAddress)
  await close(editor,'取消')
  await choose(home)
  assert.equal(await paid.inputValue(),'2')
  assert.equal(await note.inputValue(),'分区摆放')
  assert.equal(await receipt.locator('[data-count]').innerText(),'2')
  await close(receipt,'确认保存')
  assert.deepEqual(await totals(table),[38,5,33])
  await click(actions(table),'入库')
  await addSites()
  assert.equal(await candidate('水头成品库').count(),0)
  assert.equal(await candidate(warehouse).count(),1)

  await open('?sample=mixed#finished')
  await addSites()
  await candidate(store).click()
  await close(editor,'确认选择')
  await choose(factory)
  assert.equal(await paid.inputValue(),'2')
  assert.equal(await receipt.locator('[data-qty="unpaid"] input').inputValue(),'3')
  assert.match(await receipt.locator('[data-provider] input').inputValue(),/福建石材厂/)
  assert.equal(await note.inputValue(),'未购买的 3 张由工厂单独预留')
  await close(receipt,'确认保存')
  assert.deepEqual(await totals(table),[45,5,40])

  for(const [path,id] of [['#parts','P200378'],['#finished','C100887']]) {
    await open(path)
    await click(actions(id),'入库')
    await editor.locator('[data-plan="05"]').waitFor()
    assert.deepEqual(await tabs(),['全部17','平台仓库3','合伙人门店6','内部供应商2','外部供应商6'])
    await close(editor,'取消')
    assert.deepEqual(await totals(id),[0,0,0])
    await click(actions(id),'入库')
    const first=path==='#parts'?missing:home
    await candidate(first).click()
    await close(editor,'确认选择')
    assert.deepEqual(await names(),[first])
    await paid.fill('2')
    await close(receipt,'确认保存')
    assert.deepEqual(await totals(id),[2,0,2])
    await click(actions(id),'入库')
    await choose(first)
    assert.equal(await receipt.locator('.site-address span').innerText(),
      first===missing?noAddress:'福建省泉州市晋江市内坑镇锦程物流园 2 号库')
    await addSites()
    assert.equal(await candidate(first).count(),0)
  }
  console.log('入库 05 分类搜索、已有地点去重、多选、无地址地点直接入库、返回保留草稿、成品及配件首次入库通过')
}

async function selectedPicker() {
  const sites=['泉州旗舰店','水头成品库','南安成品仓']
  // Compare the same interactive state, including the order of the three clicks.
  async function selectAcrossTabs(link) {
    await page.goto(new URL(link,output).href)
    await editor.locator('[data-plan="05"]').waitFor()
    await ready()
    assert.equal((await editor.locator('.t-dialog__header-content').innerText()).trim(),'选择调入地点')
    assert.equal(await editor.locator('[data-site]').count(),16)
    assert.deepEqual(await editor.locator('[role="tab"]').allTextContents(),
      ['全部16','平台仓库2','合伙人门店6','内部供应商2','外部供应商6'])
    assert.equal(await editor.locator('[data-owner="南安石业"]').count(),0)
    assert.equal(await candidate(home).count(),0)
    assert.ok(await editor.getByRole('button',{name:'确认选择',exact:true}).isDisabled())
    const initial=await page.screenshot({clip:await editor.boundingBox(),animations:'disabled',caret:'hide'})
    for(const [i,category] of ['合伙人门店','外部供应商','内部供应商'].entries()) {
      await tab(category).click()
      await candidate(sites[i]).click()
    }
    assert.deepEqual(await editor.locator('[data-picked] strong').allInnerTexts(),sites.slice().reverse())
    await tab('平台仓库').click()
    await ready()
    await tab('全部').click()
    await ready()
    return [initial,await page.screenshot({clip:await editor.boundingBox(),animations:'disabled',caret:'hide'})]
  }
  await page.setViewportSize({width:1745,height:860})
  const standalone=await selectAcrossTabs('../../transfer-options/review/picker-05.html')
  const integrated=await selectAcrossTabs('picker-05.html')
  await shot('picker-05')
  assert.ok(standalone[0].equals(integrated[0]),'05 弹框初始状态应与独立稿一致')
  assert.ok(standalone[1].equals(integrated[1]),'跨分类多选后的 05 弹框应与独立稿一致')
  await tab('平台仓库').click()
  await page.setViewportSize({width:1024,height:680})
  await ready()
  assert.equal(await editor.locator('[data-picked]').count(),3)
  assert.ok(await editor.evaluate(box=>box.scrollWidth<=box.clientWidth+1 && box.scrollHeight<=box.clientHeight+1))
  await tab('全部').click()
  await page.setViewportSize({width:1745,height:860})
  await close(editor,'确认选择')
  await incoming.waitFor()
  const targets=()=>incoming.locator('[data-target]').evaluateAll(rows=>rows.map(row=>row.dataset.target))
  const labels=['泉州旗舰店','福建石材厂 · 水头成品库','森木家具 · 南安成品仓']
  assert.deepEqual(await targets(),labels.slice().reverse())
  for(const field of await incoming.locator('input').all()) await field.fill('1')
  const note=transfer.locator('textarea')
  await note.fill('分批到货')
  await openPicker()
  assert.equal(await editor.locator('[data-site]').count(),13)
  assert.deepEqual(await editor.locator('[role="tab"]').allTextContents(),
    ['全部13','平台仓库2','合伙人门店5','内部供应商1','外部供应商5'])
  for(const name of sites) assert.equal(await candidate(name).count(),0)
  await candidate(warehouse).click()
  await close(editor,'取消')
  assert.deepEqual(await targets(),labels.slice().reverse())
  await openPicker()
  await tab('平台仓库').click()
  await selectWithoutAddress()
  await close(editor,'确认选择')
  assert.equal(await incoming.locator('.site-address').first().innerText(),noAddress)
  assert.equal(await note.inputValue(),'分批到货')
  assert.deepEqual(await incoming.locator('input').evaluateAll(inputs=>inputs.map(input=>input.value)),['','1','1','1'])
  await newest.first().fill('1')
  await transfer.locator('[data-origin="'+factory+'"]').click()
  await openPicker()
  assert.equal(await candidate(missing).locator('.option-address').innerText(),noAddress)
  assert.equal(await candidate(factory).count(),0)
  assert.equal(await candidate(home).count(),1)
  await close(editor,'取消')
  await submit(transfer,'调拨')
  await checkGroups(review,[[home,4,[...labels,missing].map(name=>[name,1])]])
  await close(review,'确认调拨')
  assert.deepEqual(await totals(table),[35,5,30])
  await click(actions(table),'入库')
  await receipt.locator('[data-location="'+missing+'"]').click()
  assert.equal(await receipt.locator('.site-address span').innerText(),noAddress)
  console.log('05 直达入口、跨分类多选、倒序回填、取消、去重、未登记地址直接调拨、数量备注保留及调拨确认通过')
}

async function selectedExample() {
  const selected=[
    ['装点猫中心仓',4,[['厦门周转仓',1],['泉州旗舰店',1],['厦门湖里店',1],['福建石材厂仓库',1]]],
    ['泉州旗舰店',2,[['厦门湖里店',1],['装点猫中心仓',1]]],
    ['福建石材厂仓库',4,[['泉州旗舰店',2],['装点猫中心仓',2]]],
  ]
  await open('?sample=confirm-01#finished/transfer-mixed',1745,860)
  await review.waitFor()
  await ready()
  await checkGroups(review,selected)
  await shot('confirm-01')
  await compare(review,'../transfer-options/review/confirm-01.png',32,16)
  await close(review,'取消')
  assert.equal(await newest.first().inputValue(),'1')
  await newest.first().fill('2')
  await submit(transfer,'调拨')
  await checkGroups(review,[
    [home,5,[[warehouse,1],['泉州旗舰店',1],[store,1],[factory,2]]],
    ...selected.slice(1),
  ])
  assert.deepEqual(await numbers(review.locator('.sums b,.sums strong')),[3,5,11])
  await close(review,'确认调拨')
  assert.deepEqual(await totals(table),[35,5,30])
  console.log('分配清单 01 的 8 条路线、取消改量 10 → 11、确认后总库存及锁定数通过')
}

async function locationLabels() {
  await open('#finished',1184,860)
  await click(actions(table),'入库')
  const link=receipt.locator('[data-add-site]')
  assert.equal((await link.innerText()).trim(),'添加存储地点')
  assert.ok(await receipt.locator('.browser-heading').evaluate(heading=>
    [...heading.children].every(child=>child.scrollWidth<=child.clientWidth+1 && child.getBoundingClientRect().height<=26)))
  await link.click()
  assert.equal((await editor.locator('.t-dialog__header-content').innerText()).trim(),'选择存储地点')
  await close(editor,'取消')
  await close(receipt,'取消')
  await click(actions(table),'调拨')
  assert.match(await transfer.locator('.browser-heading h3').innerText(),/^调出地点/)
  assert.match(await transfer.locator('.alloc-title h3').innerText(),/^调入地点/)
  assert.equal((await transfer.locator('[data-add-target]').innerText()).trim(),'添加调入地点')
  await openPicker()
  assert.equal((await editor.locator('.t-dialog__header-content').innerText()).trim(),'选择调入地点')
  console.log('1184 × 860 入库与调拨添加入口、地点选择弹框标题及入库入口单行显示通过')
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
  assert.deepEqual(await numbers(issue.locator('.overall b')),[35,25])
  assert.deepEqual(await numbers(issue.locator('[data-summary] b,[data-summary] strong')),[2,5,5,10])
  await shot('issue')
  await close(issue,'确认出库')
  assert.deepEqual(await totals(table),[25,5,20])
  await click(actions(table),'调拨')
  await checkCards('0 / 4')
  await transfer.locator('[data-origin="'+factory+'"]').click()
  await checkCards('0 / 1','0 / 13')
  await close(transfer,'取消')
  console.log('出库定稿的多地点出库 10 张后，调拨读取剩余可售数 4、1、13')
  await open('#finished/transfer-mixed')
  await incoming.waitFor()
  assert.equal(await incoming.locator('[data-drop]').count(),2)
  await shot('transfer')
  await open('?sample=entry-origin#finished/transfer-mixed',1425,860)
  await incoming.waitFor()
  await compare(transfer,'../list-transfer-multi/review/entry-assigned.png',25)
  await submit(transfer,'调拨')
  await review.waitFor()
  await ready()
  assert.deepEqual(await numbers(review.locator('.sums b,.sums strong')),[2,3,5])
  await checkGroups(review,transitGroups)
  await close(review,'取消')
  assert.equal(await newest.first().inputValue(),'1')

  await open('?sample=confirm-origin#finished/transfer-mixed',1440,808)
  await review.waitFor()
  await checkGroups(review,transitGroups)

  await open('?sample=confirm-incoming#finished/transfer-mixed',1425,860)
  await review.waitFor()
  await ready()
  await checkGroups(review,exampleGroups)
  assert.deepEqual(await review.locator('.sums > span').allInnerTexts(),['调出 3 处','调入 4 处','合计调拨 26'])
  await shot('confirm')
  const group = sourceGroup(home)
  await group.locator('[data-amount]').last().hover()
  assert.equal(await group.evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(238, 238, 238)')
  assert.notEqual(await sourceGroup(factory).evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(238, 238, 238)')
  assert.ok(await group.locator('.shipment-grid [data-in]:nth-child(n+3)').evaluateAll(cells =>
    cells.length > 0 && cells.every(cell => getComputedStyle(cell).borderTopStyle === 'dashed')))
  await open('?sample=confirm-scroll#finished/transfer-mixed',1184,680)
  const area = review.locator('.alloc-review-scroll')
  const frame = await review.boundingBox()
  assert.equal(frame.y,48)
  assert.equal(frame.height,680-96)
  await checkGroups(review)
  assert.deepEqual(await numbers(review.locator('.sums b,.sums strong')),[3,7,20])
  assert.deepEqual(await numbers(review.locator('.shipment-origin [data-out]')),[6,2,12])
  assert.equal(await review.locator('.shipment-grid [data-in]').count(),14)
  assert.ok(await area.evaluate(e=>e.scrollWidth<=e.clientWidth+1))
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

// An equal exchange changes neither site's closing stock, even though both receive one item.
async function checkEqualExchange() {
  const flagship = '泉州旗舰店'
  const exchangeRows = () => checkGroups(review,exchangeGroups)
  await open('?sample=confirm-exchange#finished/transfer-mixed',1745,860)
  await exchangeRows()
  await open('#finished/transfer',1745,860)
  for (const [from,to] of [[home,flagship],[flagship,home]]) {
    await transfer.locator('[data-origin="'+from+'"]').click()
    await add(to)
    await newest.first().fill('1')
  }
  await submit(transfer,'调拨')
  await review.waitFor()
  await exchangeRows()
  await shot('confirm-exchange')
  await close(review,'确认调拨')
  await click(actions(table),'详情')
  await el('[data-current="locations"]').waitFor()
  assert.deepEqual(await stock(flagship,'site-total'),[2])
  assert.deepEqual(await stock(home,'site-total'),[8])
  console.log('泉州旗舰店和装点猫中心仓各调入 1、调出 1，最终库存与模拟调拨后详情一致，分别为 2 和 8')
}

// The two sources in the annotated example both receive stock in the same batch.
async function checkAvailableTransfer() {
  const flagship = '泉州旗舰店'
  await open('#finished/transfer',1745,860)
  assert.equal(await transfer.locator('[data-origin="'+home+'"] .option-meta').innerText(),'可调拨 6')
  assert.equal(await transfer.locator('[data-origin="'+flagship+'"] .option-meta').innerText(),'可调拨 2')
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
  assert.equal(await review.locator('.sums > span').last().innerText(),'合计调拨 8')
  await checkGroups(review,[[home,6,[[warehouse,1],[flagship,2],[store,3]]],[flagship,2,[[home,2]]]])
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
  const onlyTransferPicker=process.argv.includes('--picker-05')
  const onlyReceiptPicker=process.argv.includes('--receipt-picker')
  if (!onlyTransferPicker) await receiptPicker()
  if (!onlyReceiptPicker) await selectedPicker()
  if (!onlyTransferPicker && !onlyReceiptPicker) {
    await locationLabels()
    await selectedExample()
    await checkErrorButtons()
    await supplierLocations()
    await allocationExample()
    await singleDestination()
    await allocationLimits()
    await checkEqualExchange()
    await checkAvailableTransfer()
    await integrated()
    await views()
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
