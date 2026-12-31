import { chromium } from 'playwright'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'

const location = new URL('./review/', import.meta.url)
const base = new URL('index.html', location).href
const browser = await chromium.launch({ headless: true })
const context = await browser.newContext({
  locale: 'zh-CN', reducedMotion: 'reduce', viewport: { width: 1184, height: 860 }, deviceScaleFactor: 1,
})
const page = await context.newPage()
const issues = []
page.on('pageerror', e => { issues.push(e.message); console.error(e.stack?.slice(0, 420)) })
page.on('console', m => { if (m.type() === 'error') issues.push(m.text().slice(0, 220)) })
await page.route(/^https?:/i, route => { issues.push('Unexpected network'); return route.abort() })
page.setDefaultTimeout(4500)
const dialog = page.locator('.purchase-dialog')
const ui = sel => dialog.locator(sel)
const settle = async () => {
  await page.evaluate(async () => {
    await document.fonts.ready
    await Promise.all([...document.images].map(img => img.decode()))
    await Promise.allSettled(document.getAnimations().filter(a => a.playState === 'running'
      && a.effect?.getComputedTiming().iterations !== Infinity).map(a => a.finished))
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))
  })
}
async function measure() {
  return dialog.evaluate(d => {
    const b = d.querySelector('.t-dialog__body')
    const c = document.querySelector('.preview-controls')
    const r = d.getBoundingClientRect()
    return { size: [r.width, r.height], excess: [b.scrollWidth - b.clientWidth, b.scrollHeight - b.clientHeight],
      clearance: Math.round(r.top - c.getBoundingClientRect().bottom), scroll: b.scrollTop }
  })
}
async function shot(name, popup = false) {
  await settle()
  const rect = await dialog.boundingBox()
  const menu = popup ? await page.locator('.t-popup:visible').filter({has: page.locator('[data-directories]')}).first().boundingBox() : null
  const x = Math.max(Math.floor(rect.x) - 16, 0)
  const y = Math.max(Math.floor(Math.min(rect.y, menu?.y ?? Infinity)) - 16, 0)
  const right = Math.min(Math.ceil(Math.max(rect.x + rect.width, menu ? menu.x + menu.width : 0)) + 16, page.viewportSize().width)
  const bottom = Math.min(Math.ceil(Math.max(rect.y + rect.height, menu ? menu.y + menu.height : 0)) + 16, page.viewportSize().height)
  await page.screenshot({ path: fileURLToPath(new URL(name + '.png', location)),
    clip: { x, y, width: right - x, height: bottom - y }, animations: 'disabled', caret: 'hide' })
}
const provider = ui('[data-provider] input')
const qty = ui('input[placeholder="请输入变更数量"]')
const note = ui('textarea')
const submit = dialog.getByRole('button', { name: '确认保存' })
const tabs = page.locator('[data-directories]:visible')
async function choose(directory, name, capture = false) {
  await provider.click()
  await tabs.waitFor()
  assert.deepEqual(await tabs.getByRole('tab').allTextContents(), ['供应商', '租户'])
  await tabs.getByRole('tab', { name: directory, exact: true }).click()
  const option = page.locator('.t-select__list:visible').getByText(name, { exact: true })
  await option.waitFor()
  if (capture) {
    await page.mouse.move(2, 2)
    await shot('supplier-tabs', true)
  }
  await option.click()
  await tabs.waitFor({ state: 'hidden' })
  await page.waitForFunction(([s, value]) => document.querySelector(s)?.value.includes(value),
    ['[data-provider] input', name])
}

const warning = '请确认供货方已将未购买的商品单独预留给装点猫，不再销售给其他客户。'
const notice = ui('#reservation-notice')
const switcher = page.locator('.preview-controls')
async function checkDirection(paid) {
  const total = paid ? 20 : 22
  await ui('.limit').filter({ hasText: '/' + total + '（可变更数）' }).waitFor()
  await settle()
  assert.deepEqual(await ui('dd').allTextContents(), [String(total), '2', String(total - 2)])
  assert.equal(await provider.count(), paid ? 0 : 1)
  assert.equal(await notice.count(), paid ? 0 : 1)
  if (!paid) {
    assert.equal((await notice.textContent()).trim(), warning)
    assert.equal(await notice.locator('svg').count(), 1)
    assert.ok(await notice.evaluate(el => el.getBoundingClientRect().bottom <
      document.querySelector('input[placeholder="请输入变更数量"]').getBoundingClientRect().top))
  }
  const font = el => el.evaluate(node => {
    const style = getComputedStyle(node)
    return [style.fontSize, style.lineHeight, style.color]
  })
  assert.deepEqual(await font(ui('.limit')), await font(ui('dt').first()))
}
async function checkPositiveInteger() {
  await qty.fill('')
  await qty.press('0')
  assert.equal(await qty.inputValue(), '')
  await qty.pressSequentially('10')
  assert.equal(await qty.inputValue(), '10')
  for (const key of ['-', '+', '.', 'e', 'x', 'Space']) {
    await qty.press(key)
    assert.equal(await qty.inputValue(), '10', key)
  }
  // Replace the entire selection in a single input event without using the system clipboard.
  for (const text of ['0', '01', '-1', '+2', '1.5', '1e1', '5件', ' 3', '12']) {
    await qty.evaluate((input, value) => {
      input.setRangeText(value, 0, input.value.length, 'end')
      input.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste', data: value }))
    }, text)
    assert.equal(await qty.inputValue(), text === '12' ? '12' : '10', text)
  }
  await qty.clear()
  assert.equal(await qty.inputValue(), '')
}
async function checkLimit(total) {
  await checkPositiveInteger()
  await qty.fill(String(total + 1))
  await ui('.t-form-item-tips').filter({ hasText: '本次最多可变更 ' + total }).waitFor()
  assert.equal(await submit.isDisabled(), true)
  for (const n of [total - 1, total]) {
    await qty.fill(String(n))
    await settle()
    assert.equal(await submit.isDisabled(), false)
    assert.equal(await ui('[data-projection], .stock-effect').count(), 0)
  }
}
async function checkFlow() {
  await page.goto(base + '#02/unpaid')
  await checkDirection(false)
  assert.equal(await switcher.locator('input').count(), 2)
  const start = await measure()
  assert.deepEqual(start.excess, [0, 0])
  assert.ok(start.clearance > 16)
  await shot('02')
  await choose('租户', '森木家具', true)
  await checkLimit(22)
  await note.fill('装点猫单独预留')
  await ui('.t-textarea__limit').filter({ hasText: '7/200' }).waitFor()
  const initialHeight = (await note.boundingBox()).height
  await note.fill('备注内容'.repeat(51))
  await settle()
  assert.equal((await note.inputValue()).length, 200)
  assert.ok((await note.boundingBox()).height > initialHeight)
  await note.fill('供货方已确认单独预留')
  await choose('供应商', '福建石材厂')
  await qty.fill('5')
  await qty.blur()
  await page.mouse.move(2, 2)
  await settle()
  assert.equal(await ui('[data-projection], .stock-effect').count(), 0)
  assert.deepEqual((await measure()).size, start.size)
  await shot('filled')
  await qty.fill('22')
  await submit.click()
  await page.getByText('模拟保存成功').waitFor()
  await page.getByRole('button', { name: '重新打开购买变更' }).click()
  await qty.waitFor()
  assert.equal(await qty.inputValue(), '')
  await submit.click()
  await ui('.t-form-item-tips').filter({ hasText: '请输入变更数量' }).waitFor()
  await qty.fill('5')
  await submit.click()
  await ui('[role="alert"]').filter({ hasText: '请选择供应商' }).waitFor()
  assert.ok(await notice.isVisible())
  await choose('供应商', '安溪家具厂')
  assert.equal(await ui('.provider-feedback .error').count(), 0)
  await switcher.getByText('转已购买', { exact: true }).click()
  await checkDirection(true)
  await checkLimit(20)
  await qty.blur()
  await page.mouse.move(2, 2)
  await shot('paid')
  await dialog.getByRole('button', { name: '取消' }).click()
  await page.getByRole('button', { name: '重新打开购买变更' }).waitFor()
  await switcher.getByText('转未购买', { exact: true }).click()
  await checkDirection(false)
  console.log('02 已核对正整数键入、模拟粘贴、清空必填、双向总库存上限、供应商、备注和模拟保存')
}

async function checkSizes() {
  for (const [width, height] of [[1745, 860], [639, 860], [1280, 632], [390, 844]]) {
    await page.setViewportSize({ width, height })
    await checkDirection(false)
    const geometry = await measure()
    assert.ok(geometry.size[0] < width && geometry.size[1] < height)
    assert.equal(geometry.excess[0], 0)
    assert.ok(geometry.clearance >= 0)
    if (width === 639) {
      assert.deepEqual(geometry.excess, [0, 0])
      assert.ok(geometry.clearance > 16)
      await page.mouse.move(2, 2)
      await shot('compact')
      await choose('供应商', '福建石材厂')
    }
    console.log(width, height, JSON.stringify(geometry))
  }
}
try {
  await checkFlow()
  await checkSizes()
  assert.deepEqual(issues, [])
} finally {
  await browser.close()
}
