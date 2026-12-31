import { chromium } from 'playwright'
import { fileURLToPath } from 'node:url'
import { writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'

const review = new URL('./review/', import.meta.url)
const url = new URL('index.html', review).href
const browser = await chromium.launch({ headless: true })
const desktop = { width: 1440, height: 900 }
const context = await browser.newContext({ viewport: desktop, locale:'zh-CN', deviceScaleFactor: 1, reducedMotion:'reduce' })
const errors = [], shots = {}
await context.route(/^https?:/i, route => {
  errors.push('意外联网 ' + route.request().url().slice(0, 120))
  return route.abort()
})
const page = await context.newPage()
page.setDefaultTimeout(5000)
page.on('pageerror', err => { console.log(err.stack?.slice(0, 440)); errors.push(err.message) })
page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text().slice(0, 180)) })
const plans = ['01','02','03','04','05']
const el = selector => page.locator(selector)
const dialog = el('.list-transfer-dialog:visible')
const check = el('.zdm-admin-confirm-dialog:visible').filter({ has: el('[data-batch-review]') })
const ui = selector => dialog.locator(selector)
const btn = name => dialog.getByRole('button', {name, exact:true})
const input = key => ui('[data-quantity="' + key + '"] input')
const origin = name => ui('[data-origin="' + name + '"]')
const home = '装点猫中心仓', factory = '福建石材厂仓库', store = '泉州旗舰店', target = '厦门周转仓'
const selectOption = name => el('.t-select__list:visible').getByText(name, {exact:true}).click()
const summary = async () => (await ui('[data-summary] b, [data-summary] strong').allInnerTexts()).map(Number)
async function ready() {
  await page.mouse.move(2,2)
  await page.evaluate(async () => {
    const frame = () => new Promise(r => requestAnimationFrame(r))
    await document.fonts.ready
    await Promise.all(Array.from(document.images, image => image.decode()))
    await frame()
    await Promise.allSettled(document.getAnimations().filter(a => a.playState === 'running' &&
      a.effect?.getComputedTiming().iterations !== Infinity).map(a => a.finished))
    await frame()
  })
}
async function open(id, path='finished/transfer-mixed', viewport=desktop) {
  await page.setViewportSize(viewport)
  await page.goto('about:blank')
  await page.goto(url + '?plan=' + id + '#' + path)
  await el('.stock-page').waitFor()
  if (path.includes('/transfer')) await ui('[data-plan="' + id + '"]').waitFor()
  await ready()
}
async function shot(name, subject=dialog) {
  await ready()
  const { width, height } = page.viewportSize()
  const box = subject && await subject.boundingBox()
  const clip = box && { x:Math.max(0,Math.floor(box.x)-12), y:Math.max(0,Math.floor(box.y)-12),
    width:Math.min(width,Math.ceil(box.width)+25), height:Math.min(height,Math.ceil(box.height)+25) }
  shots[name] = [width, height, clip ? '弹框' : '页面']
  await page.screenshot({ path: fileURLToPath(new URL(name + '.png', review)), animations:'disabled', caret:'hide',
    ...(clip ? {clip} : {}) })
}
const layout = () => dialog.evaluate(d => {
  const dims = selector => {
    const e = d.querySelector(selector)
    return [e.clientWidth,e.clientHeight,e.scrollWidth,e.scrollHeight]
  }
  return { content:dims('.move-body'), body:dims('.t-dialog__body'), box:[d.offsetWidth,d.offsetHeight] }
})
async function views() {
  await open('01','finished')
  await shot('list', null)
  for (const plan of plans) {
    await open(plan)
    await shot(plan)
    console.log(plan, JSON.stringify(await layout()), await summary(), await ui('.t-dialog__footer button').allInnerTexts())
    if (plan === '05') {
      await btn('下一步').click()
      await shot('05-target')
    }
  }
}

const action = (sku='C100826') => el('[data-actions="' + sku + '"] [data-list-transfer]')
const place = name => ui('[data-place]').getByText(name, {exact:true}).click()
const go = () => btn('确认调拨').click()
const close = () => btn('取消').click()
async function siteSelect(name) {
  await ui('[data-site] input').click()
  await selectOption(name)
}
async function choose(id, name) {
  if (id === '01' || id === '03') await origin(name).click()
  if (id === '04') {
    await ui('[data-add-source] input').click()
    await selectOption(name)
  }
}
async function readBalance(id='C100826') {
  return (await el(['total','locked','available'].map(key=>'[data-'+key+'="'+id+'"]').join(',')).allInnerTexts()).map(Number)
}
async function checkList() {
  await open('01','finished')
  assert.equal(await el('[data-list-transfer]').count(),10)
  for (const key of ['C100865','C100887']) assert.equal(await action(key).getAttribute('aria-disabled'),'true')
  for (const [width,height] of [[1440,900],[1280,760],[1184,860],[960,800],[639,860]]) {
    await page.setViewportSize({width,height})
    await ready()
    const cells = el('[data-actions="C100826"] a')
    assert.deepEqual(await cells.allInnerTexts(),['详情','入库','出库','调拨'])
    const ops = await cells.evaluateAll(arr=>arr.map(e=>e.getBoundingClientRect().toJSON()))
    assert.ok(ops.every((a,i)=>a.y === ops[0].y && a.right <= width + 1 && (!i || Math.abs(a.left-ops[i-1].right-16)<1)), '操作区宽度 ' + width)
  }
  await page.setViewportSize(desktop)
  await action().focus()
  await page.keyboard.press('Enter')
  await input(0).waitFor()
  assert.deepEqual(await summary(),[0,0,0,0])
  assert.ok(await ui('[data-site] input').isDisabled())
  await shot('blank')
  await go()
  await ui('.move-alert').waitFor()
  assert.ok(await ui('[data-place] input:checked').count() === 0)
  await close()
  await dialog.waitFor({state:'hidden'})
  assert.deepEqual(await readBalance(),[35,5,30])
  console.log('列表顺序、无库存与锁定禁用、键盘入口、空白提交通过')
}

async function checkPlans() {
  for (const id of plans) {
    console.log('调拨录入',id)
    await open(id,'finished/transfer')
    const primary = btn(id==='05'?'下一步':'确认调拨')
    await choose(id,home)
    await input(0).fill('7')
    await ui('[role="alert"]').filter({hasText:'超过可调拨数量'}).waitFor()
    assert.ok(await primary.isDisabled())
    assert.deepEqual(await summary(), [0,0,0,0])
    await input(0).fill('2')
    assert.ok(await primary.isEnabled())
    assert.deepEqual(await summary(), [1,2,0,2])
    await choose(id,factory)
    await input(2).fill('3')
    await input(3).fill('5')
    assert.deepEqual(await summary(),[2,5,5,10])
    if(id==='03'){
      await origin(home).click()
      assert.deepEqual(await summary(),[1,3,5,8])
      await origin(home).click()
      assert.equal(await input(0).inputValue(),'2')
    }
    if(id==='04') {
      await btn('移除'+home).click()
      assert.deepEqual(await summary(),[1,3,5,8])
      await choose(id,home)
      assert.equal(await input(0).inputValue(),'')
      await input(0).fill('2')
    }
    if(id==='05') {
      await primary.click()
      await dialog.getByText('上一步',{exact:true}).click()
      assert.equal(await input(3).inputValue(),'5')
      await primary.click()
    }
    await place('装点猫仓库')
    await ui('[data-site] input').click()
    await el('.t-select__list:visible').getByText(target,{exact:true}).waitFor()
    assert.equal(await el('.t-select__list:visible').getByText(home,{exact:true}).count(),0)
    await selectOption(target)
    assert.match(await ui('[data-address]').innerText(),/锦兴物流园/)
    await ui('textarea').fill('按购买状态分开打包，送至厦门周转仓')
    await go()
    await check.waitFor()
    assert.equal(await check.locator('[data-check-site]').count(),2)
    assert.equal(await check.locator('[data-after]').innerText(),'10')
    for (const word of [home, factory, target, '福建石材厂', '未购买', '按购买状态分开打包']) assert.ok((await check.innerText()).includes(word))
    if(id==='01') await shot('review',check)
    await check.getByRole('button',{name:'取消',exact:true}).click()
    await dialog.waitFor()
    assert.deepEqual(await summary(),[2,5,5,10])
    assert.equal(await ui('[data-site] input').inputValue(),target)
    assert.match(await ui('textarea').inputValue(),/按购买状态分开打包/)
    await go()
    await check.getByRole('button',{name:'确认调拨',exact:true}).click()
    await check.waitFor({state:'hidden'})
    assert.deepEqual(await readBalance(),[35,5,30])
    await el('[data-detail="299661244026"]').click()
    await el('[data-current="locations"]').waitFor()
    const balances = async (name, selector) => (await el('[data-card="'+name+'"] ['+selector+']').allInnerTexts()).map(Number)
    assert.deepEqual(await balances(home,'data-site-total'),[6])
    assert.deepEqual(await balances(target,'data-part-total'),[5,5])
    assert.deepEqual(await balances(factory,'data-part-total'),[2,15])
    assert.deepEqual(await balances(factory,'data-part-locked'),[1,2])
    if(id==='01') {
      await el('[data-section="orders"]').click()
      await el('[data-order-qty]').first().waitFor()
      assert.deepEqual((await el('[data-order-qty]').allInnerTexts()).map(Number),[2,1,2])
      await el('[data-section="history"]').click()
      await el('[data-delta]').first().waitFor()
      assert.deepEqual((await el('[data-delta]').allInnerTexts()).slice(0,6),['-5','+5','-3','+3','-2','+2'])
    }
  }
  console.log('五版从空表调出两处、同地过滤、二次确认返回、调入分布、购买状态与锁定库存通过')
}

async function checkInputs() {
  await open('01','finished/transfer')
  const first = input(0)
  await first.click()
  for (const s of ['0','-1','01','0.2','abc']) {
    await first.fill(s)
    assert.equal(await first.inputValue(),'')
  }
  const ime = await context.newCDPSession(page)
  const compose = text => ime.send('Input.imeSetComposition',{ text, selectionStart:text.length, selectionEnd:text.length })
  try {
    await compose('1')
    await ready()
    assert.equal(await first.inputValue(),'1')
    assert.deepEqual(await summary(),[1,1,0,1])
    await compose('11')
    assert.equal(await first.inputValue(),'11')
    await ui('.move-quantity [role="alert"]').waitFor()
    assert.ok(await btn('确认调拨').isDisabled())
    await first.hover()
    await ui('[data-quantity="0"] .t-input__suffix-clear').click()
    await ready()
    assert.equal(await first.inputValue(),'')
    assert.deepEqual(await summary(),[0,0,0,0])
    await page.keyboard.press('6')
    assert.equal(await first.inputValue(),'6')
    assert.deepEqual(await summary(),[1,6,0,6])
    await page.keyboard.press('Backspace')
    assert.equal(await first.inputValue(),'')
  } finally { await ime.detach() }
  await first.pressSequentially('1222')
  await origin(factory).click()
  assert.ok((await origin(home).innerText()).includes('数量超限'))
  await input(2).fill('4')
  assert.ok(await btn('确认调拨').isDisabled())
  await origin(home).click()
  assert.equal(await first.inputValue(),'1222')
  await first.fill('')
  assert.deepEqual(await summary(),[1,4,0,4])
  await place('装点猫仓库')
  await siteSelect(home)
  await origin(home).click()
  assert.ok(await input(0).isDisabled())
  await go()
  await check.waitFor()
  assert.equal(await check.locator('[data-after]').innerText(),'12')
  assert.equal(await check.locator('[data-check-site]').count(),1)
  await check.getByRole('button',{name:'取消',exact:true}).click()
  await close()
  await dialog.waitFor({state:'hidden'})
  assert.deepEqual(await readBalance(),[35,5,30])
  console.log('首位数字、组字、超量、点击清空、退格、跨地点超限、调入已有地点与取消通过')
}

async function checkParts() {
  await open('01','parts')
  assert.equal(await action('P200378').getAttribute('aria-disabled'),'true')
  await action('P200406').click()
  await origin(store).click()
  await input(4).fill('2')
  await place('供应商')
  await ui('[data-organisation] input').click()
  const tabs=el('[data-directories]:visible').last()
  await tabs.getByRole('tab',{name:'租户',exact:true}).click()
  await selectOption('悦居家居')
  await siteSelect('其他')
  await go()
  await ui('[role="alert"]').filter({hasText:'请输入详细地址'}).waitFor()
  await ui('[data-region] input').click()
  for(const name of ['福建省','福州市','鼓楼区']) await page.getByText(name,{exact:true}).last().click()
  await ui('[data-street] input').fill('光华路 12 号')
  await go()
  await check.waitFor()
  assert.match(await check.innerText(),/鼓楼区.*光华路 12 号/)
  assert.equal(await check.locator('[data-check-site]').count(),1)
  await check.getByRole('button',{name:'取消',exact:true}).click()
  assert.equal(await ui('[data-street] input').inputValue(),'光华路 12 号')
  await close()
  await dialog.waitFor({state:'hidden'})
  await open('03','parts/transfer-mixed')
  assert.deepEqual(await summary(),[2,2,5,7])
  await shot('parts')
  console.log('配件列表、租户自填地址、单处调拨及多处示例通过')
}

async function checkExisting() {
  await open('01','finished/issue')
  const issue=el('.list-issue-dialog:visible')
  await issue.locator('[data-source="0"] input').fill('1')
  assert.deepEqual(await issue.locator('header .overall b').allInnerTexts(),['35','34'])
  await issue.getByRole('button',{name:'取消',exact:true}).click()
  await issue.waitFor({state:'hidden'})
  await el('[data-detail="299661244026"]').click()
  await el('[data-transfer="'+factory+'"][data-source="3"]').click()
  assert.equal(await el('#transfer-limit').innerText(),'/18（可调拨数）')
  const detail=el('.t-dialog:visible').filter({has:el('#transfer-limit')})
  await detail.locator('[data-place]').getByText('供应商',{exact:true}).click()
  assert.equal(await detail.locator('[data-organisation] input').inputValue(),'福建石材厂')
  await detail.locator('[data-site] input').click()
  await el('.t-select__list:visible').getByText('水头成品库',{exact:true}).waitFor()
  assert.equal(await el('.t-select__list:visible').getByText(factory,{exact:true}).count(),0)
  console.log('原列表出库、详情单地点调拨入口与限额通过')
}

async function checkCompare() {
  await page.setViewportSize({width:1184,height:860})
  await page.goto(new URL('compare.html',review).href)
  const panel=page.frameLocator('iframe')
  const move=panel.locator('.list-transfer-dialog:visible')
  for (const id of plans) {
    await el('nav [href="#'+id+'"]').click()
    await move.locator('[data-plan="'+id+'"]').waitFor()
    await move.locator('[data-summary] strong').filter({hasText:'10'}).waitFor()
    const active = el('nav [aria-current]')
    assert.equal(await active.getAttribute('href'),'#'+id)
    assert.equal(await el('.open').getAttribute('href'),'index.html?plan='+id+'#finished/transfer-mixed')
    assert.deepEqual(await move.locator('[data-summary] b').allInnerTexts(),['2','5','5'])
    await move.evaluate(async d => {
      await document.fonts.ready
      await Promise.allSettled(document.getAnimations().filter(a=>a.effect?.getComputedTiming().iterations!==Infinity).map(a=>a.finished))
    })
    const bounds = await move.boundingBox()
    assert.ok(bounds.y>=50 && bounds.y+bounds.height<=860 && bounds.x>=0 && bounds.x+bounds.width<=1184)
    const overflow=await move.locator('.move-body').evaluate(e=>[e.scrollWidth-e.clientWidth,e.scrollHeight-e.clientHeight])
    assert.equal(overflow[0],0)
    console.log('对比页',id,'垂直滚动',overflow[1])
    if (id==='01') await shot('compare',null)
  }
  await el('select').selectOption('finished')
  const row=panel.locator('[data-actions="C100826"] [data-list-transfer]')
  await row.waitFor()
  await move.waitFor({state:'hidden'})
  await row.click()
  await move.locator('[data-plan="05"]').waitFor()
  assert.equal(await move.locator('[data-summary] strong').innerText(),'0')
  await el('select').selectOption('parts/transfer-mixed')
  await move.locator('[data-summary] strong').filter({hasText:'7'}).waitFor()
  await el('select').selectOption('finished/transfer')
  await move.locator('[data-summary] strong').filter({hasText:'0'}).waitFor()
  await move.locator('[data-quantity="0"] input').fill('4')
  await el('button').click()
  await move.locator('[data-summary] strong').filter({hasText:'0'}).waitFor()
}

try {
  await checkCompare()
  await checkInputs()
  await checkParts()
  await checkExisting()
  await checkList()
  await checkPlans()
  await views()
  assert.deepEqual(errors, [])
  await writeFile(new URL('render.json',review),JSON.stringify({
    browser:'Chromium ' + browser.version(),locale:'zh-CN',dpr:1,zoom:'100%',shots
  },null,2) + '\n')
} finally {
  await browser.close()
}
