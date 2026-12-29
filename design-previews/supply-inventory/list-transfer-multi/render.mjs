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
const plans = ['06','07','08','09','10']
const el = selector => page.locator(selector)
const dialog = el('.allocation-dialog:visible')
const check = el('.zdm-admin-confirm-dialog:visible').filter({ has: el('[data-review]') })
const ui = selector => dialog.locator(selector)
const btn = name => dialog.getByRole('button', {name, exact:true})
const input = key => ui('[data-amount="alloc-' + key + '"] input')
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
  return { content:dims('.alloc-body'), body:dims('.t-dialog__body'), box:[d.offsetWidth,d.offsetHeight] }
})
const second='厦门湖里店'
const go=()=>btn('确认调拨').click()
const editor=el('.alloc-editor:visible')
async function views() {
  await open('07','finished')
  await shot('list',null)
  for (const id of plans) {
    await open(id)
    await shot(id)
    console.log(id, await summary(), JSON.stringify(await layout()))
    assert.deepEqual(await summary(),[2,2,5,5,10])
    if(id==='10') {
      await dialog.getByText('上一步',{exact:true}).click()
      await shot('10-plan')
      await btn('下一步').click()
    }
    if (id==='07') {
      await go()
      await check.waitFor()
      await shot('review',check)
      await check.getByRole('button',{name:'取消',exact:true}).click()
      await ui('[data-add-target]').first().click()
      await editor.waitFor()
      await editor.locator('[data-place]').getByText('装点猫门店',{exact:true}).click()
      await editor.locator('[data-site] input').click()
      await selectOption(store)
      await shot('target',editor)
    }
  }
}

const modalButton=(modal,name)=>modal.getByRole('button',{name,exact:true})
const editPlace=name=>editor.locator('[data-place]').getByText(name,{exact:true}).click()
const recipient=name=>ui('[data-recipient="'+name+'"]')
const buttonWith=selector=>el('.t-dialog:visible').filter({has:el(selector)})
const removeModal=buttonWith('[data-delete]')
const changeModal=buttonWith('[data-switch]')
async function pick(name,place=name===target?'装点猫仓库':'装点猫门店') {
  await editPlace(place)
  await editor.locator('[data-site] input').click()
  await selectOption(name)
  await editor.locator('[data-address]').waitFor()
}
async function add(name) {
  await ui('[data-add-target]').click()
  await pick(name)
  await modalButton(editor,'确认添加').click()
  await dialog.waitFor()
}
async function route(key,from,to) {
  if(key!==1) await ui('[data-add-route]').click()
  await ui('[data-from="'+key+'"] input').click()
  await selectOption(from)
  await ui('[data-choose="'+key+'"]').click()
  await pick(to)
  await modalButton(editor,'确认选择').click()
  await dialog.waitFor()
}
const qtyAt=(d,key)=>input(d+'-'+key)
const totals=async()=> (await el(['total','locked','available'].map(k=>'[data-'+k+'="C100826"]').join(',')).allInnerTexts()).map(Number)
async function checkDistribution() {
  assert.deepEqual(await totals(),[35,5,30])
  await el('[data-detail="299661244026"]').click()
  await el('[data-current="locations"]').waitFor()
  const numbers=async (name,key)=>(await el('[data-card="'+name+'"] ['+key+']').allInnerTexts()).map(Number)
  assert.deepEqual(await numbers(home,'data-site-total'),[5])
  assert.deepEqual(await numbers(factory,'data-part-total'),[3,15])
  assert.deepEqual(await numbers(factory,'data-part-locked'),[1,2])
  assert.deepEqual(await numbers(target,'data-part-total'),[4,2])
  assert.deepEqual(await numbers(second,'data-part-total'),[1,3])
  await el('[data-section="orders"]').click()
  await el('[data-order-qty]').first().waitFor()
  assert.deepEqual((await el('[data-order-qty]').allInnerTexts()).map(Number),[2,1,2])
  await el('[data-section="history"]').click()
  await el('[data-delta]').first().waitFor()
  const deltas=(await el('[data-delta]').allInnerTexts()).slice(0,10).map(Number)
  assert.deepEqual(deltas.slice().sort((a,b)=>a-b),[-3,-2,-2,-2,-1,1,2,2,2,3])
}
async function checkPlans() {
  for (const id of plans) {
    console.log('空白录入',id)
    await open(id,'finished/transfer')
    if(id==='07') await shot('blank')
    if(id==='10'){
      for(const [l,n] of [[0,3],[2,2],[3,5]]) await qtyAt('plan',l).fill(String(n))
      await btn('下一步').click()
    }
    if(id==='09') {
      await route(1,home,target)
      await qtyAt(1,0).fill('2')
      await route(2,factory,target)
      await qtyAt(2,2).fill('2')
      await qtyAt(2,3).fill('2')
      await route(3,home,second)
      await qtyAt(3,0).fill('1')
      await route(4,factory,second)
      await qtyAt(4,3).fill('3')
    } else {
      await add(target)
      await qtyAt(1,0).fill('2')
      assert.deepEqual(await summary(),[1,1,2,0,2])
      if(id==='06') await origin(factory).click()
      await qtyAt(1,2).fill('2')
      await qtyAt(1,3).fill('2')
      assert.deepEqual(await summary(),[2,1,4,2,6])
      if(id==='10') {
        await go()
        await ui('[role="alert"]').filter({hasText:'还有 4 张'}).waitFor()
        await shot('incomplete')
      }
      await add(second)
      await qtyAt(2,3).fill('3')
      if(id==='06') await origin(home).click()
      await qtyAt(2,0).fill('1')
    }
    assert.deepEqual(await summary(),[2,2,5,5,10])
    if(id==='08') await recipient(target).click()
    if(id==='10'){
      await dialog.getByText('上一步',{exact:true}).click()
      assert.equal(await qtyAt('plan',0).inputValue(),'3')
      await btn('下一步').click()
    }
    await ui('textarea').fill('同车分批，按地点核对')
    await qtyAt(1,0).fill('6')
    await ui('.error').first().waitFor()
    assert.ok(await btn('确认调拨').isDisabled())
    if(id==='07') await shot('overflow')
    await qtyAt(1,0).fill('2')
    await go()
    await check.waitFor()
    assert.deepEqual(await check.locator('[data-after]').allInnerTexts(),['6','4'])
    assert.equal(await check.locator('[data-leg]').count(),5)
    assert.equal(await check.locator('[data-check="'+second+'"] [data-leg]').count(),2)
    assert.match(await check.innerText(),/同车分批/)
    await modalButton(check,'取消').click()
    await dialog.waitFor()
    assert.deepEqual(await summary(),[2,2,5,5,10])
    assert.equal(await ui('textarea').inputValue(),'同车分批，按地点核对')
    await go()
    await modalButton(check,'确认调拨').click()
    await check.waitFor({state:'hidden'})
    await checkDistribution()
  }
  console.log('五版从空表到双向分配、超限、二次确认返回、调拨后分布及锁定明细通过')
}

async function checkEdges(){
  await open('07','finished')
  const action=sku=>el('[data-actions="'+sku+'"] [data-list-transfer]')
  assert.deepEqual(await el('[data-actions="C100826"] a').allInnerTexts(),['详情','入库','出库','调拨'])
  for(const key of ['C100865','C100887']) assert.equal(await action(key).getAttribute('aria-disabled'),'true')
  await action('C100826').click()
  assert.deepEqual(await summary(),[0,0,0,0,0])
  await go()
  await ui('.alloc-error').filter({hasText:'请添加调入地点'}).waitFor()
  await add(target)
  const f=qtyAt(1,0)
  for(const value of ['0','1e2','0.2','-2','01']) {
    await f.fill(value)
    assert.equal(await f.inputValue(),'')
  }
  await f.click()
  const ime=await context.newCDPSession(page)
  const compose=text=>ime.send('Input.imeSetComposition',{text,selectionStart:text.length,selectionEnd:text.length})
  try {
    await compose('1')
    await ready()
    assert.equal(await f.inputValue(),'1')
    assert.deepEqual(await summary(),[1,1,1,0,1])
    await compose('11')
    assert.equal(await f.inputValue(),'11')
    await ui('[data-invalid]').first().waitFor()
    await f.hover()
    await ui('[data-amount="alloc-1-0"] .t-input__suffix-clear').click()
    assert.equal(await f.inputValue(),'')
    assert.deepEqual(await summary(),[0,0,0,0,0])
    await page.keyboard.press('6')
    await page.keyboard.press('Backspace')
    assert.equal(await f.inputValue(),'')
  } finally {await ime.detach()}
  await f.fill('2')
  await ui('[data-add-target]').click()
  await editPlace('装点猫仓库')
  await editor.locator('[data-site] input').click()
  await el('.t-select__list:visible').getByText(home,{exact:true}).waitFor()
  assert.equal(await el('.t-select__list:visible').getByText(target,{exact:true}).count(),0)
  await selectOption(home)
  await modalButton(editor,'确认添加').click()
  await ui('[data-amount="alloc-2-0"]').getByText('同一地点').waitFor()
  assert.equal(await qtyAt(2,0).count(),0)
  await btn('更换'+home).click()
  await pick(second)
  await modalButton(editor,'确认选择').click()
  await qtyAt(2,0).fill('4')
  assert.deepEqual(await summary(),[1,2,6,0,6])
  await go()
  assert.equal(await check.locator('[data-check]').count(),2)
  assert.deepEqual(await check.locator('[data-after]').allInnerTexts(),['2','4'])
  await modalButton(check,'取消').click()
  await btn('移除'+second).click()
  await modalButton(removeModal,'取消').click()
  assert.equal(await qtyAt(2,0).inputValue(),'4')
  await qtyAt(1,2).fill('1')
  await btn('移除'+second).click()
  await modalButton(removeModal,'确认移除').click()
  assert.deepEqual(await summary(),[2,1,3,0,3])
  await go()
  assert.equal(await check.locator('[data-leg]').count(),2)
  assert.deepEqual(await check.locator('[data-after]').allInnerTexts(),['3'])
  await modalButton(check,'取消').click()
  await btn('取消').click()
  assert.deepEqual(await totals(),[35,5,30])
  await open('09')
  await ui('[data-from="1"] input').click()
  await selectOption(store)
  await modalButton(changeModal,'取消').click()
  assert.equal(await qtyAt(1,0).inputValue(),'2')
  await ui('[data-from="1"] input').click()
  await selectOption(store)
  await modalButton(changeModal,'确认更换').click()
  await qtyAt(1,4).fill('1')
  assert.deepEqual(await summary(),[3,2,4,5,9])
  await open('10')
  await dialog.getByText('上一步',{exact:true}).click()
  await qtyAt('plan',2).fill('1')
  await qtyAt('plan',3).fill('6')
  await btn('下一步').click()
  assert.ok(await btn('确认调拨').isDisabled())
  await qtyAt(1,2).fill('1')
  await qtyAt(1,3).fill('3')
  assert.ok(await btn('确认调拨').isEnabled())
  await go()
  await check.waitFor()
  console.log('自调拦截、重复地点过滤、单调出多调入、多调出单调入、输入与清空、移除与更换、按来源核对通过')
}
async function checkTenant(){
  await open('07','parts/transfer-mixed')
  assert.deepEqual(await summary(),[2,2,3,5,8])
  await shot('parts')
  await open('07','parts')
  await el('[data-actions="P200406"] [data-list-transfer]').click()
  for (const i of [1,2]) {
    await ui('[data-add-target]').click()
    await editPlace('供应商')
    await editor.locator('[data-organisation] input').click()
    await el('[data-directories]:visible').getByRole('tab',{name:'租户'}).click()
    await selectOption('悦居家居')
    await editor.locator('[data-site] input').click()
    await selectOption('其他')
    await editor.locator('[data-region] input').click()
    for(const name of ['福建省','福州市','鼓楼区']) await page.getByText(name,{exact:true}).last().click()
    await editor.getByPlaceholder('请输入详细地址').fill('光华路 '+i+' 号')
    await modalButton(editor,'确认添加').click()
    await qtyAt(i,0).fill('1')
  }
  await go()
  await check.waitFor()
  assert.equal(await check.locator('[data-check]').count(),2)
  for (const i of [1,2]) assert.ok((await check.innerText()).includes('光华路 '+i+' 号'))
  await modalButton(check,'取消').click()
  await btn('更换悦居家居 · 其他 2').click()
  assert.equal(await editor.getByPlaceholder('请输入详细地址').inputValue(),'光华路 2 号')
  console.log('配件调拨、同一租户的两个独立手填地址与回显通过')
}

async function checkCompare() {
  await page.setViewportSize({width:1184,height:860})
  await page.goto(new URL('compare.html',review).href)
  const panel=page.frameLocator('iframe')
  const move=panel.locator('.allocation-dialog:visible')
  for (const id of plans) {
    await el('nav [href="#'+id+'"]').click()
    await move.locator('[data-plan="'+id+'"]').waitFor()
    await move.locator('[data-summary] strong').filter({hasText:'10'}).waitFor()
    const active = el('nav [aria-current]')
    assert.equal(await active.getAttribute('href'),'#'+id)
    assert.equal(await el('.open').getAttribute('href'),'index.html?plan='+id+'#finished/transfer-mixed')
    assert.deepEqual(await move.locator('[data-summary] b').allInnerTexts(),['2','2','5','5'])
    await move.evaluate(async d => {
      await document.fonts.ready
      await Promise.allSettled(document.getAnimations().filter(a=>a.effect?.getComputedTiming().iterations!==Infinity).map(a=>a.finished))
    })
    const bounds = await move.boundingBox()
    assert.ok(bounds.y>=50 && bounds.y+bounds.height<=860 && bounds.x>=0 && bounds.x+bounds.width<=1184)
    const overflow=await move.locator('.alloc-body').evaluate(e=>[e.scrollWidth-e.clientWidth,e.scrollHeight-e.clientHeight])
    assert.equal(overflow[0],0)
    const inner=await move.locator('.entry-panel,.alloc-scroll').evaluateAll(es=>es.map(e=>[e.scrollWidth-e.clientWidth,e.scrollHeight-e.clientHeight]))
    assert.ok(!inner.some(([x,y])=>x>1||y>1),id+' 组件内滚动 '+JSON.stringify(inner))
    assert.ok(overflow[1]<=1,id+' 正文滚动 '+overflow[1])
    console.log('对比页',id,'垂直滚动',overflow[1])
    if (id==='07') await shot('compare',null)
  }
  for (const [mode,summary] of [['split',['1','2','2','5','7']],['merge',['2','1','4','2','6']]]) {
    await el('select').selectOption(mode)
    await move.locator('[data-summary] strong').filter({hasText:summary.at(-1)}).waitFor()
    assert.deepEqual(await move.locator('[data-summary] b, [data-summary] strong').allInnerTexts(),summary)
  }
  await el('select').selectOption('finished')
  const row=panel.locator('[data-actions="C100826"] [data-list-transfer]')
  await row.waitFor()
  await move.waitFor({state:'hidden'})
  await row.click()
  await move.locator('[data-plan="10"]').waitFor()
  assert.equal(await move.locator('[data-summary] strong').innerText(),'0')
  await el('select').selectOption('parts/transfer-mixed')
  await move.locator('[data-summary] strong').filter({hasText:'8'}).waitFor()
  await el('select').selectOption('finished/transfer')
  await move.locator('[data-summary] strong').filter({hasText:'0'}).waitFor()
  await move.locator('[data-amount="alloc-plan-0"] input').fill('4')
  await el('button').click()
  await move.locator('[data-summary] strong').filter({hasText:'0'}).waitFor()
}

try {
  await checkCompare()
  await checkEdges()
  await checkTenant()
  await views()
  await checkPlans()
  assert.deepEqual(errors, [])
  await writeFile(new URL('render.json',review),JSON.stringify({
    browser:'Chromium ' + browser.version(),locale:'zh-CN',dpr:1,zoom:'100%',shots
  },null,2) + '\n')
} finally {
  await browser.close()
}
