import { chromium } from 'playwright'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'

const location = new URL('./review/', import.meta.url)
const base = new URL('index.html', location).href
const browser = await chromium.launch({ headless: true })
const context = await browser.newContext({
  locale: 'zh-CN', reducedMotion: 'reduce', viewport: { width: 1745, height: 860 }, deviceScaleFactor: 1,
})
const page = await context.newPage()
const issues = []
page.on('pageerror', e => { issues.push(e.message); console.error(e.stack?.slice(0, 420)) })
page.on('console', m => { if (m.type() === 'error') issues.push(m.text().slice(0, 220)) })
await page.route(/^https?:/i, route => { issues.push('Unexpected network'); return route.abort() })
page.setDefaultTimeout(4500)
const dialog = page.locator('.purchase-dialog')
const ui = sel => dialog.locator(sel)
const versions = ['02', '03', '04', '05', '06']
const settle = async () => {
  await page.evaluate(async () => {
    await document.fonts.ready
    await Promise.all([...document.images].map(img => img.decode()))
    await Promise.allSettled(document.getAnimations().filter(a => a.playState === 'running'
      && a.effect?.getComputedTiming().iterations !== Infinity).map(a => a.finished))
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))
  })
}
async function open(id, direction = 'unpaid') {
  await page.goto(base + '#' + id + '/' + direction)
  await ui('[data-version="' + id + '"]').waitFor({ state: 'visible' })
  await ui('.limit').filter({ hasText: direction === 'paid' ? '/18' : '/20' }).waitFor()
  await settle()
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
async function gallery() {
  for (const id of versions) {
    await open(id)
    const size = await measure()
    assert.deepEqual(size.excess, [0, 0])
    assert.ok(size.clearance > 16)
    console.log(id, JSON.stringify(size))
    await shot(id)
  }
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
async function checkProjection(counts, total) {
  await ui('[data-projection]').waitFor()
  const actual = await ui('[data-projection] .change-numbers').evaluateAll(els =>
    els.map(e => [Number(e.firstChild.textContent), Number(e.querySelector('strong').innerText)]))
  assert.deepEqual(actual, counts)
  assert.equal(await ui('.effect-site strong').innerText(), '该地点总库存 ' + total + '，数量不变')
}
async function checkFlow() {
  for (const id of versions) {
    await open(id)
    assert.deepEqual(await ui('dd').allTextContents(), ['22', '2', '20'])
    assert.equal(await ui('.limit').innerText(), '/20（可变更数）')
    assert.equal(await ui('[data-provider]').count(), 1)
    await qty.fill('21')
    await ui('.t-form-item-tips').filter({ hasText: '本次最多可变更 20' }).waitFor()
    assert.equal(await submit.isDisabled(), true)
    await qty.fill('20')
    assert.equal(await ui('[data-projection]').count(), 0)
    if (id === '05') await qty.fill('')
    if (id === '02') {
      await submit.click()
      await ui('.t-form-item-tips').filter({ hasText: '请选择供应商' }).waitFor()
      await qty.fill('')
    }
    await choose('租户', '森木家具', id === '05')
    await qty.fill('20')
    await checkProjection([[22, 2], [0, 20]], 22)
    await note.fill('装点猫单独预留')
    await ui('.t-textarea__limit').filter({ hasText: '7/200' }).waitFor()
    if (id === '02') {
      const start = (await note.boundingBox()).height
      await note.fill('备注内容'.repeat(51))
      await settle()
      assert.equal((await note.inputValue()).length, 200)
      assert.ok((await note.boundingBox()).height > start)
      await note.fill('')
      await choose('供应商', '福建石材厂')
      await qty.fill('3')
      await checkProjection([[22, 19], [0, 3]], 22)
      await submit.click()
      await page.getByText('模拟保存成功').waitFor()
      await page.getByRole('button', { name: '重新打开购买变更' }).click()
      await qty.waitFor()
      assert.equal(await qty.inputValue(), '')
    }
    await open(id, 'paid')
    assert.deepEqual(await ui('dd').allTextContents(), ['20', '2', '18'])
    assert.equal(await ui('[data-provider]').count(), 0)
    assert.equal(await ui('.limit').innerText(), '/18（可变更数）')
    await qty.fill('3')
    await checkProjection([[20, 17], [5, 8]], 25)
    if (id === '05') {
      await qty.blur()
      await page.mouse.move(2, 2)
      await shot('paid')
    }
    await dialog.getByRole('button', { name: '取消' }).click()
    await page.getByRole('button', { name: '重新打开购买变更' }).waitFor()
    console.log(id, '两个方向、供应商、多行备注、上限及两行试算均已核对')
  }
}
async function checkSizes() {
  for (const [width, height] of [[639, 860], [1280, 632], [390, 844]]) {
    await page.setViewportSize({ width, height })
    const summary = []
    for (const id of versions) {
      await open(id)
      const geometry = await measure()
      summary.push([id, geometry.excess, geometry.clearance])
      if (id === '05' && width === 639) await shot('compact')
      if (width === 639 && (id === '03' || id === '04')) await shot('compact-' + id)
      assert.ok(geometry.size[0] < width && geometry.size[1] < height)
      assert.equal(geometry.excess[0], 0, id + ' at ' + width)
      assert.ok(geometry.clearance >= 0, 'preview controls ' + id + ' at ' + width)
      if (width === 639) await choose('供应商', '安溪家具厂')
    }
    console.log(width, JSON.stringify(summary))
  }
}
try {
  await gallery()
  if (!process.argv.includes('--gallery')) {
    await page.locator('.preview-controls').getByText('转已购买', { exact: true }).click()
    await ui('.limit').filter({ hasText: '/18' }).waitFor()
    await page.locator('.preview-controls').getByText('03', { exact: false }).first().click()
    await ui('[data-version="03"]').waitFor()
    await page.locator('.preview-controls').getByText('转未购买', { exact: true }).click()
    await ui('.limit').filter({ hasText: '/20' }).waitFor()
    await checkFlow()
    await checkSizes()
  }
  assert.deepEqual(issues, [])
} finally {
  await browser.close()
}
