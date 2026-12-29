import { chromium } from 'playwright'
import { fileURLToPath } from 'node:url'
import { writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'

const out = new URL('./review/', import.meta.url)
const url = new URL('index.html', out).href
const browser = await chromium.launch({ headless: true })
const desktop = { width: 1745, height: 860 }
const context = await browser.newContext({ viewport: desktop, locale: 'zh-CN', reducedMotion: 'reduce', deviceScaleFactor: 1 })
const shots = {}, errors = []
await context.route(/^https?:/i, route => {
  errors.push('预览访问外部服务 ' + route.request().url().slice(0, 120))
  return route.abort()
})
const page = await context.newPage()
page.setDefaultTimeout(5400)
page.on('pageerror', error => { console.error(error.stack?.slice(0, 510)); errors.push(error.message) })
page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 180)) })
const el = selector => page.locator(selector)
const dialog = el('.list-issue-dialog:visible')
const ui = selector => dialog.locator(selector)
const panel = ui('.entry-panel')
const qty = key => ui('[data-source="' + key + '"] input')
const source = key => ui('[data-source="' + key + '"]')
const fillAll = key => source(key).getByText('全部', { exact: true }).click()
const note = ui('textarea')
const confirm = dialog.getByRole('button', { name: '确认出库' })
const cancel = dialog.getByRole('button', { name: '取消' })
const site = name => ui('[data-location="' + name + '"]')
const link = id => el('[data-actions="' + id + '"] [data-list-issue]')
const home = '装点猫中心仓', store = '泉州旗舰店', factory = '福建石材厂仓库'
const table = 'C100826', base = 'P200406'
const select = async name => {
  await site(name).click()
  await ui('[data-active-site="' + name + '"]').waitFor()
}
const resize = (width, height) => page.setViewportSize({ width, height })
async function ready() {
  await page.mouse.move(2, 2)
  await page.evaluate(async () => {
    const frame = () => new Promise(r => requestAnimationFrame(r))
    await document.fonts.ready
    await Promise.all(Array.from(document.images, image => image.decode()))
    await frame()
    await Promise.allSettled(document.getAnimations()
      .filter(animation => animation.playState === 'running' && animation.effect?.getComputedTiming().iterations !== Infinity)
      .map(animation => animation.finished))
    await frame()
    await frame()
  })
}
async function open(hash = '#finished', viewport = desktop) {
  await page.goto('about:blank')
  await page.setViewportSize(viewport)
  await page.goto(url + hash)
  await el('.stock-page').waitFor()
  await ready()
}
async function shot(name) {
  await ready()
  const { width, height } = page.viewportSize()
  shots[name] = [width, height]
  await page.screenshot({ animations: 'disabled', caret: 'hide', path: fileURLToPath(new URL(name + '.png', out)) })
}
async function layout() {
  await ready()
  return dialog.evaluate(d => {
    const dims = key => {
      const el = d.querySelector(key)
      return [el.clientWidth, el.clientHeight, el.scrollWidth, el.scrollHeight]
    }
    return { panel: dims('.entry-panel'), options: dims('.site-options'), body: dims('.t-dialog__body'),
      viewport: [innerWidth, innerHeight], box: ['x','y','width','height'].map(k => d.getBoundingClientRect()[k]) }
  })
}

async function designViews() {
  await open()
  await link(table).waitFor()
  await shot('list')
  await link(table).click()
  await qty(0).waitFor()
  await shot('empty')
  await cancel.click()
  await dialog.waitFor({ state: 'hidden' })
  await open('#finished/issue-mixed')
  await qty(2).waitFor()
  await shot('mixed')
  const box = await dialog.boundingBox()
  await page.screenshot({ path: fileURLToPath(new URL('issue-dialog.png', out)), caret: 'hide', animations: 'disabled',
    clip: { x: Math.floor(box.x) - 16, y: Math.floor(box.y) - 16, width: box.width + 33, height: box.height + 33 } })
  shots['issue-dialog'] = ['mixed', '弹框及外侧 16px']
  assert.deepEqual(await summary(), [2, 5, 5, 10])
  assert.equal(await ui('[data-issue-limit]').innerText(), '30')
  assert.deepEqual(await ui('.issue-max').allInnerTexts(), ['/4（可出库数）', '/18（可出库数）'])
  assert.equal(await ui('[data-add-site],.t-select').count(), 0)
  assert.ok(await qty(3).evaluate(e => e.inputMode === 'numeric' && e.getAttribute('aria-label')?.includes('福建石材厂')))
  console.log('桌面', await layout())
  await qty(3).fill('19')
  await qty(3).blur()
  await shot('excess')
  const invalid = await layout()
  assert.equal(invalid.panel[1], invalid.panel[3])
  await qty(3).fill('5')
  await qty(3).blur()
  await resize(639, 860)
  await shot('narrow')
  const stats = await layout()
  console.log('窄屏', stats)
  assert.equal(stats.panel[1], stats.panel[3])
  assert.equal(stats.panel[0], stats.panel[2])
  assert.ok(await confirm.isVisible())
}

const summary = async () => (await ui('[data-summary] b,[data-summary] strong').allInnerTexts()).map(Number)
const listBalance = async id => (await el(['total','locked','available'].map(key => '[data-' + key + '="' + id + '"]').join(',')).allInnerTexts()).map(Number)
async function checkList() {
  await open('#finished')
  assert.equal(await el('[data-list-issue]').count(), 10)
  for (const id of ['C100865', 'C100887']) {
    assert.equal(await link(id).getAttribute('aria-disabled'), 'true')
    assert.equal(await link(id).getAttribute('title'), '暂无可出库库存')
  }
  for (const [w, h] of [[1745, 860], [1280, 760], [960, 810], [639, 860]]) {
    await resize(w, h)
    await ready()
    const ops = el('[data-actions="C100826"] a')
    assert.deepEqual(await ops.allInnerTexts(), ['详情', '入库', '出库'])
    const [first, second, third] = await ops.evaluateAll(list => list.map(a => a.getBoundingClientRect().toJSON()))
    assert.ok(first.y === second.y && second.y === third.y && second.left - first.right === 16 &&
      third.left - second.right === 16 && third.right <= w, '列表操作对齐 ' + w)
  }
  await page.setViewportSize(desktop)
  await link(table).focus()
  await page.keyboard.press('Enter')
  await qty(0).waitFor()
  assert.equal(await qty(0).inputValue(), '')
  assert.deepEqual(await summary(), [0, 0, 0, 0])
  await confirm.click()
  await dialog.getByText('请至少填写一处出库数量', { exact: true }).waitFor()
  assert.ok(await qty(0).evaluate(input => input === document.activeElement))
  for (const value of ['0', '01', '-2', '1.5', '3张']) {
    await qty(0).fill(value)
    assert.equal(await qty(0).inputValue(), '')
  }
  await qty(0).fill('2')
  await qty(0).fill('2.8')
  assert.equal(await qty(0).inputValue(), '2')
  await note.fill('中心仓现货')
  await select(store)
  await note.fill('门店备注')
  assert.ok(await dialog.getByText('请至少填写一项出库数量', { exact: true }).isVisible())
  await select(factory)
  await confirm.click()
  await ui('[data-active-site="' + store + '"]').waitFor()
  assert.ok(await qty(4).evaluate(input => input === document.activeElement))
  await note.fill('')
  await select(home)
  assert.equal(await qty(0).inputValue(), '2')
  assert.equal(await note.inputValue(), '中心仓现货')
  await site(home).focus()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await ui('[data-active-site="' + factory + '"]').waitFor()
  await fillAll(2)
  assert.equal(await qty(2).inputValue(), '4')
  assert.equal(await qty(3).inputValue(), '')
  await qty(3).fill('19')
  assert.ok(await confirm.isDisabled())
  assert.deepEqual(await summary(), [2, 6, 0, 6])
  await select(home)
  assert.ok(await confirm.isDisabled())
  await select(factory)
  await fillAll(3)
  assert.equal(await qty(3).inputValue(), '18')
  assert.ok(await confirm.isEnabled())
  assert.deepEqual(await summary(), [2, 6, 18, 24])
  await cancel.click()
  await dialog.waitFor({ state: 'hidden' })
  assert.deepEqual(await listBalance(table), [35, 5, 30])
  console.log('列表、禁用、键盘、正整数、备注校验、单行全部、超量、取消均通过')
}
async function checkSubmit() {
  await open('#finished/issue')
  await qty(0).fill('2')
  await note.fill('中心仓备货')
  await select(factory)
  await qty(2).fill('3')
  await qty(3).fill('5')
  await note.fill('福建石材厂分开打包')
  assert.deepEqual(await summary(), [2, 5, 5, 10])
  await confirm.click()
  await dialog.waitFor({ state: 'hidden' })
  assert.deepEqual(await listBalance(table), [25, 5, 20])
  assert.deepEqual(await listBalance('C100827'), [20, 2, 18])
  await el('[data-detail="299661244026"]').click()
  await el('[data-current="locations"]').waitFor()
  const values = async selector => (await el(selector).allInnerTexts()).map(Number)
  assert.deepEqual(await values('[data-balance]'), [25, 5, 20])
  assert.deepEqual(await values('[data-split]'), [10, 15])
  assert.deepEqual(await values('[data-card="' + factory + '"] [data-part-total]'), [2, 15])
  await el('[data-section="orders"]').click()
  await el('[data-order-qty]').first().waitFor()
  assert.deepEqual(await values('[data-order-qty]'), [2, 1, 2])
  await el('[data-section="history"]').click()
  await el('[data-type]').first().waitFor()
  assert.deepEqual((await el('[data-type]').allInnerTexts()).slice(0, 3), ['出库', '出库', '出库'])
  assert.deepEqual((await values('[data-delta]')).slice(0, 3), [-5, -3, -2])
  assert.deepEqual((await values('[data-stock-flow] span')).slice(0, 6), [22, 17, 25, 22, 8, 6])
  assert.deepEqual((await el('[data-change-note]').allInnerTexts()).slice(0, 3),
    ['备注：福建石材厂分开打包', '备注：福建石材厂分开打包', '备注：中心仓备货'])
  console.log('多地点整批出库、规格隔离、库存分布、锁定订单、逐条记录全部通过')
}

async function checkAccessories() {
  await open('#parts', { width: 1440, height: 900 })
  assert.equal(await link('P200378').getAttribute('aria-disabled'), 'true')
  assert.equal(await link('P200379').getAttribute('aria-disabled'), 'true')
  await link(base).click()
  await qty(0).waitFor()
  assert.equal(await ui('[data-issue-limit]').innerText(), '68')
  await fillAll(0)
  assert.equal(await qty(0).inputValue(), '24')
  await select('泉州五金厂仓库')
  await note.fill('配件'.repeat(110))
  assert.equal((await note.inputValue()).length, 200)
  await note.fill('底座单独装箱')
  await note.blur()
  await qty(3).fill('6')
  await qty(3).blur()
  assert.deepEqual(await summary(), [2, 24, 6, 30])
  await shot('parts')
  await confirm.click()
  await dialog.waitFor({ state: 'hidden' })
  assert.deepEqual(await listBalance(base), [50, 12, 38])
  await link(base).click()
  await ui('[data-active-site="' + store + '"]').waitFor()
  await select(home)
  assert.ok(await qty(0).isDisabled())
  assert.equal(await source(0).getByText('全部', { exact: true }).getAttribute('aria-disabled'), 'true')
  await select(store)
  await fillAll(4)
  await select('泉州五金厂仓库')
  await fillAll(3)
  await confirm.click()
  await dialog.waitFor({ state: 'hidden' })
  assert.deepEqual(await listBalance(base), [12, 12, 0])
  assert.equal(await link(base).getAttribute('aria-disabled'), 'true')
  console.log('配件、200 字备注、锁定行禁用、可出库耗尽后列表禁用均通过')
}

async function checkSources() {
  await open('#finished')
  await el('[data-actions="C100826"]').getByText('入库', { exact: true }).click()
  const receipt = el('.receipt-dialog:visible')
  await receipt.locator('[data-location="' + factory + '"]').click()
  await receipt.locator('[data-qty="unpaid"] input').fill('3')
  await receipt.locator('[data-provider] input').click()
  await el('[data-directories]:visible').getByRole('tab', { name: '租户' }).click()
  await el('.t-select__list:visible').getByText('森木家具', { exact: true }).click()
  await receipt.getByRole('button', { name: '确认保存' }).click()
  await receipt.waitFor({ state: 'hidden' })
  assert.deepEqual(await listBalance(table), [38, 5, 33])
  await link(table).click()
  await select(factory)
  const lines = ui('.issue-lines tbody tr')
  assert.equal(await lines.count(), 3)
  assert.match(await lines.last().innerText(), /森木家具/)
  await lines.last().getByText('全部', { exact: true }).click()
  assert.deepEqual(await summary(), [1, 0, 3, 3])
  assert.equal(await qty(3).inputValue(), '')
  await confirm.click()
  await dialog.waitFor({ state: 'hidden' })
  assert.deepEqual(await listBalance(table), [35, 5, 30])
  await el('[data-detail="299661244026"]').click()
  await el('[data-issue][data-source="3"]').click()
  const detail = el('.stock-dialog:visible')
  assert.equal(await detail.locator('#issue-limit').innerText(), '/18（可出库数）')
  await detail.getByRole('button', { name: '取消' }).click()
  await detail.waitFor({ state: 'hidden' })
  await el('[data-convert][data-source="3"]').click()
  assert.equal(await el('.purchase-dialog:visible .limit').innerText(), '/20（可变更数）')
  console.log('分栏入库增加第二家供货方、货源独立出库、明细出库与购买变更上限通过')
}

async function checkSpace() {
  await open('#finished/issue-mixed')
  for (const [w,h] of [[1280, 632], [960, 820], [768, 860], [639, 720], [390, 844]]) {
    await resize(w,h)
    const { body, panel, box: [x,y,width,height] } = await layout()
    assert.ok(x >= 0 && y >= 0 && x + width <= w && y + height <= h, '弹框边界 ' + w)
    assert.equal(body[0], body[2], '正文宽度 ' + w)
    assert.equal(panel[0], panel[2], '明细宽度 ' + w)
    await note.scrollIntoViewIfNeeded()
    assert.ok(await note.evaluate(node => {
      const end = node.getBoundingClientRect().bottom
      const footer = node.closest('.t-dialog').querySelector('.t-dialog__footer')
      return end <= footer.getBoundingClientRect().top
    }), '备注可滚到可见区域 ' + w)
  }
  await page.mouse.click(2, 2)
  await dialog.waitFor({state: 'hidden'})
  assert.deepEqual(await listBalance(table), [35, 5, 30])
  console.log('低屏、窄屏、遮罩取消不扣库存通过')
}

try {
  await designViews()
  await checkList()
  await checkSubmit()
  await checkAccessories()
  await checkSources()
  await checkSpace()
  assert.deepEqual(errors, [])
  await writeFile(new URL('render.json', out), JSON.stringify({
    browser: 'Chromium ' + browser.version(), locale: 'zh-CN', dpr: 1, zoom: '100%', shots,
  }, null, 2) + '\n')
} finally {
  await browser.close()
}
