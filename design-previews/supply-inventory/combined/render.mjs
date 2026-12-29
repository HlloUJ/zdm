import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { readFile, writeFile } from 'node:fs/promises'
import { chromium } from 'playwright'

// Only the offline composition is opened. All requests to real services are blocked.
const output = new URL('review/', import.meta.url)
const url = new URL('index.html', output)
const browser = await chromium.launch({ headless: true })
const context = await browser.newContext({
  locale: 'zh-CN', viewport: { width: 1745, height: 860 }, deviceScaleFactor: 1, reducedMotion: 'reduce',
})
const errors = [], shots = {}
await context.route(/^https?:/i, route => {
  errors.push(route.request().url())
  return route.abort()
})
const page = await context.newPage()
page.setDefaultTimeout(5500)
page.on('pageerror', e => { errors.push(e.message); console.error(e.stack?.slice(0, 460)) })
page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 240)) })
const el = selector => page.locator(selector)
const dialog = el('.purchase-dialog:visible')
const qty = dialog.locator('input[placeholder="请输入变更数量"]')
const note = dialog.locator('textarea')
const provider = dialog.locator('[data-provider] input')
const submit = dialog.getByRole('button', { name: '确认保存' })
const keyAction = key => el('[data-convert][data-source="' + key + '"]')
const size = (width, height) => page.setViewportSize({ width, height })
const finished = '#finished/299661244026/'
const parts = '#parts/299663455306/'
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
async function open(hash, width = 1745, height = 860) {
  await page.goto('about:blank')
  await size(width, height)
  await page.goto(url.href + hash)
  await el('.stock-page').waitFor()
  await ready()
}
async function shot(name) {
  await ready()
  const { width, height } = page.viewportSize()
  if (width >= 639) assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  const png = await page.screenshot({
    path: fileURLToPath(new URL(name + '.png', output)), animations: 'disabled', caret: 'hide',
  })
  shots[name] = [width, height]
  return png
}
async function section(tab) {
  await el('[data-section="' + tab + '"]').click()
  await el('[data-current="' + tab + '"]').waitFor()
}
async function choose(tab, name) {
  await provider.click()
  const tabs = el('[data-directories]:visible')
  await tabs.waitFor()
  assert.deepEqual(await tabs.getByRole('tab').allTextContents(), ['供应商', '租户'])
  await tabs.getByRole('tab', { name: tab, exact: true }).click()
  await el('.t-select__list:visible').getByText(name, { exact: true }).click()
  await tabs.waitFor({ state: 'hidden' })
  assert.ok((await provider.inputValue()).includes(name))
}
async function checkDialog(product, site, counts, unpaid) {
  await qty.waitFor()
  await ready()
  assert.equal(await dialog.locator('.sku-item strong').innerText(), product)
  assert.equal(await dialog.locator('[data-site]').getAttribute('data-site'), site)
  assert.deepEqual(await numbers(dialog.locator('dd')), counts)
  assert.deepEqual(await dialog.locator('[data-purchase-status]').allInnerTexts(),
    unpaid ? ['已购买', '未购买'] : ['未购买', '已购买'])
  assert.equal(await dialog.locator('.limit').innerText(), '/' + counts[0] + '（可变更数）')
  assert.equal(await provider.count(), Number(unpaid))
  assert.equal(await dialog.locator('#reservation-notice svg').count(), Number(unpaid))
  assert.equal(await el('.preview-controls,.stock-effect').count(), 0)
  if (unpaid) assert.equal((await dialog.locator('#reservation-notice').innerText()).trim(),
    '请确认供货方已将未购买的商品单独预留给装点猫，不再销售给其他客户。')
  const body = dialog.locator('.t-dialog__body')
  assert.ok(await body.evaluate(b => b.scrollWidth <= b.clientWidth))
  const box = await dialog.boundingBox()
  assert.ok(box.x >= 0 && box.y >= 0 && box.x + box.width <= page.viewportSize().width &&
    box.y + box.height <= page.viewportSize().height)
}
async function save() {
  await submit.click()
  await dialog.waitFor({ state: 'hidden' })
}
async function cancel() {
  await dialog.getByRole('button', { name: '取消' }).click()
  await dialog.waitFor({ state: 'hidden' })
}

async function views() {
  await open('#finished')
  await el('[data-actions="C100826"]').waitFor()
  await shot('list')
  await el('[data-actions="C100826"]').getByText('入库', { exact: true }).click()
  const receipt = el('.receipt-dialog:visible')
  await receipt.locator('[data-active-site="装点猫中心仓"]').waitFor()
  assert.equal(await receipt.locator('[data-location]').count(), 3)
  await shot('receipt')
  await receipt.getByRole('button', { name: '取消' }).click()
  await receipt.waitFor({ state: 'hidden' })
  await el('[data-detail="299661244026"]').click()
  await keyAction(0).waitFor()
  assert.deepEqual(await balances(), [35, 5, 30])
  assert.deepEqual(await split(), [15, 20])
  const original = await readFile(new URL('../simple/review/detail-01.png', import.meta.url))
  const detail = await shot('detail')
  console.log('库存详情 01 整屏与原图相同', original.equals(detail))
  await size(1440, 900)
  await keyAction(0).click()
  await checkDialog('岩板圆餐桌', '装点猫中心仓', [8, 2, 6], true)
  const box = await dialog.boundingBox()
  await choose('供应商', '福建石材厂')
  await qty.fill('5')
  await qty.blur()
  await note.fill('供货方已确认单独预留')
  await note.blur()
  await ready()
  assert.equal((await dialog.boundingBox()).height, box.height)
  assert.equal(await dialog.locator('[data-preview],.stock-effect').count(), 0)
  await shot('purchase')
  await cancel()
  assert.deepEqual(await split(), [15, 20])
  await keyAction(3).click()
  await checkDialog('岩板圆餐桌', '福建石材厂仓库', [20, 2, 18], false)
  await qty.fill('20')
  await qty.blur()
  await shot('paid')
  await cancel()
  console.log('已核对成品现货列表、16 分栏入库、01 详情及 02 双向弹框')
}

// The same order can occupy two purchase states after a partial conversion.
async function orderTotals() {
  await section('orders')
  await el('[data-order]').first().waitFor()
  return el('tr:has([data-order])').evaluateAll(rows => {
    const totals = {}
    for (const row of rows) {
      const order = row.querySelector('[data-order]').dataset.order
      const name = row.querySelector('[data-responsible]').innerText
      const store = row.querySelector('[data-order-store]').innerText
      const key = [order, store, name].join('/')
      totals[key] = (totals[key] || 0) + Number(row.querySelector('[data-order-qty]').innerText)
    }
    return totals
  })
}
async function assertLimit(max) {
  await qty.fill('0')
  assert.equal(await qty.inputValue(), '')
  await qty.fill('10')
  for (const invalid of ['0', '-1', '1.5', '03', '1e2', '2件']) {
    await qty.fill(invalid)
    assert.equal(await qty.inputValue(), '10', invalid)
  }
  await qty.fill(String(max + 1))
  await dialog.getByText('本次最多可变更 ' + max, { exact: true }).waitFor()
  assert.ok(await submit.isDisabled())
  await qty.fill(String(max))
  assert.ok(await submit.isEnabled())
}
async function orderFlow() {
  await open(finished + 'locations')
  const before = await orderTotals()
  assert.deepEqual(Object.values(before).sort(), [1, 2, 2])
  await section('locations')
  await keyAction(3).click()
  await checkDialog('岩板圆餐桌', '福建石材厂仓库', [20, 2, 18], false)
  await assertLimit(20)
  await qty.fill('19')
  await note.fill('福建石材厂已结算 19 张')
  await save()
  assert.deepEqual(await balances(), [35, 5, 30])
  assert.deepEqual(await split(), [34, 1])
  const row = key => el('.site-line:has([data-convert][data-source="' + key + '"])')
  assert.deepEqual(await numbers(row(2).locator('[data-part-total],[data-part-locked],[data-part-sale]')), [24, 2, 22])
  assert.deepEqual(await numbers(row(3).locator('[data-part-total],[data-part-locked],[data-part-sale]')), [1, 1, 0])
  assert.equal(await row(3).locator('[data-issue]').getAttribute('aria-disabled'), 'true')
  assert.equal(await row(3).locator('[data-transfer]').getAttribute('aria-disabled'), 'true')
  assert.equal(await keyAction(3).getAttribute('aria-disabled'), 'false')
  assert.deepEqual(await orderTotals(), before)
  assert.equal(await el('[data-order]').count(), 4)
  await section('history')
  const top = el('tr:has([data-change="0"])')
  await top.waitFor()
  assert.equal(await top.locator('[data-type]').innerText(), '购买变更')
  assert.equal(await top.locator('[data-delta]').innerText(), '19')
  assert.deepEqual(await top.locator('[data-purchase-status]').allInnerTexts(), ['未购买', '已购买'])
  assert.deepEqual(await numbers(top.locator('[data-stock-flow] span')), [25, 25])
  assert.match(await el('[data-change-note="0"]').innerText(), /福建石材厂已结算 19 张/)
  await section('locations')
  await keyAction(3).click()
  await checkDialog('岩板圆餐桌', '福建石材厂仓库', [1, 1, 0], false)
  await qty.fill('1')
  await save()
  assert.deepEqual(await split(), [35, 0])
  assert.deepEqual(await balances(), [35, 5, 30])
  assert.equal(await keyAction(3).count(), 0)
  assert.deepEqual(await orderTotals(), before)
  assert.equal(await el('[data-order]').count(), 3)
  await section('locations')
  await keyAction(2).click()
  await checkDialog('岩板圆餐桌', '福建石材厂仓库', [25, 3, 22], true)
  await choose('供应商', '福建石材厂')
  await qty.fill('25')
  await save()
  assert.deepEqual(await split(), [10, 25])
  assert.deepEqual(await orderTotals(), before)
  console.log('已核对超限、部分及全部变更、订单预留、双向变更与历史记录')
}
async function accessoryFlow() {
  await open('#finished', 1440, 900)
  await page.getByText('配件库存管理', { exact: true }).first().click()
  await el('[data-detail="299663455306"]').click()
  await keyAction(0).click()
  await checkDialog('岩板餐桌底座', '装点猫中心仓', [28, 4, 24], true)
  await assertLimit(28)
  await submit.click()
  await dialog.getByText('请选择供应商', { exact: true }).last().waitFor()
  assert.ok(await dialog.locator('#reservation-notice').isVisible())
  await choose('租户', '森木家具')
  await note.fill('供货方已确认单独预留'.repeat(21))
  assert.equal((await note.inputValue()).length, 200)
  await note.fill('合作方已确认预留')
  await note.blur()
  await el('.t-message:visible').waitFor({ state: 'hidden' })
  await shot('parts')
  await save()
  assert.deepEqual(await balances(), [80, 12, 68])
  assert.deepEqual(await split(), [2, 78])
  const home = el('[data-card="装点猫中心仓"]')
  assert.match(await home.innerText(), /森木家具（成品现货供应商）/)
  await home.locator('[data-convert]').click()
  await checkDialog('岩板餐桌底座', '装点猫中心仓', [28, 4, 24], false)
  await qty.fill('28')
  await save()
  assert.deepEqual(await split(), [30, 50])
  assert.deepEqual(await balances(), [80, 12, 68])
  await el('[data-back-to-list]').click()
  await el('[data-total="P200406"]').waitFor()
  assert.deepEqual(await numbers(el('[data-total="P200406"],[data-locked="P200406"],[data-available="P200406"]')), [80, 12, 68])
  console.log('已核对配件、供应商必选、租户、200 字备注、返回列表')
}
async function bookmarks() {
  await open(finished + 'change-0', 639, 860)
  await checkDialog('岩板圆餐桌', '装点猫中心仓', [8, 2, 6], true)
  await shot('narrow')
  await choose('供应商', '安溪家具厂')
  await qty.fill('8')
  await page.mouse.click(2, 2)
  await dialog.waitFor({ state: 'hidden' })
  assert.deepEqual(await split(), [15, 20])
  assert.equal(new URL(page.url()).hash, finished + 'locations')
  await open(finished + 'change-3', 1184, 860)
  await checkDialog('岩板圆餐桌', '福建石材厂仓库', [20, 2, 18], false)
  await qty.fill('20')
  await qty.blur()
  await ready()
  const box = await dialog.boundingBox()
  assert.equal(box.width, 668)
  assert.equal(box.height, 616)
  await save()
  assert.deepEqual(await split(), [35, 0])
  assert.deepEqual(await balances(), [35, 5, 30])
  await open(parts + 'change-0', 1280, 632)
  await checkDialog('岩板餐桌底座', '装点猫中心仓', [28, 4, 24], true)
  assert.ok(await dialog.locator('.t-dialog__body').evaluate(e => e.scrollHeight > e.clientHeight))
  await size(390, 844)
  await checkDialog('岩板餐桌底座', '装点猫中心仓', [28, 4, 24], true)
  await cancel()
  console.log('已核对直达入口、窄屏、低屏、遮罩取消与原始数据')
}
try {
  await views()
  await orderFlow()
  await accessoryFlow()
  await bookmarks()
  assert.deepEqual(errors, [])
  await writeFile(new URL('render.json', output), JSON.stringify({
    browser: 'Chromium ' + browser.version(), locale: 'zh-CN', dpr: 1, zoom: '100%', shots,
  }, null, 2) + '\n')
} finally {
  await browser.close()
}
