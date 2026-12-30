import { chromium } from 'playwright'
import { fileURLToPath } from 'node:url'
import { readFile, writeFile } from 'node:fs/promises'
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
const id = '08'
const el = selector => page.locator(selector)
const dialog = el('.allocation-dialog:visible')
const check = el('.zdm-admin-confirm-dialog:visible').filter({ has: el('[data-review]') })
const ui = selector => dialog.locator(selector)
const btn = name => dialog.getByRole('button', {name, exact:true})
const input = key => ui('[data-amount="alloc-' + key + '"] input')
const home = '装点猫中心仓', factory = '福建石材厂仓库', store = '泉州旗舰店', target = '厦门周转仓'
const selectOption = name => el('.t-select__list:visible').getByText(name, {exact:true}).click()
const subtotals = async () => (await ui('.alloc-subtotal').allInnerTexts()).map(t=>t.replace(/\s+/g,' '))
const summary = async () => (await ui('[data-summary] b, [data-summary] strong').allInnerTexts()).map(Number)
async function assertAssigned(...expected) {
  const values=await ui('[data-assigned] > span:last-child').allInnerTexts()
  assert.deepEqual(values,expected)
  assert.equal(await ui('.alloc-amount .alloc-max, .alloc-amount [id$="-max"]').count(),0)
  assert.doesNotMatch(await ui('.alloc-destinations').innerText(),/（可调拨数）/)
}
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
async function open(path='finished/transfer-mixed', viewport=desktop, layout='pair') {
  await page.setViewportSize(viewport)
  await page.goto('about:blank')
  await page.goto(url + '?layout=' + layout + '#' + path)
  await el('.stock-page').waitFor()
  if (path.includes('/transfer')) await ui('[data-plan="' + id + '"]').waitFor()
  await ready()
}
async function shot(name, subject=dialog, hoverCell) {
  await ready()
  if (hoverCell) await hoverCell.hover()
  const { width, height } = page.viewportSize()
  const box = subject && await subject.boundingBox()
  const clip = box && { x:Math.max(0,Math.floor(box.x)-12), y:Math.max(0,Math.floor(box.y)-12),
    width:Math.min(width,Math.ceil(box.width)+25), height:Math.min(height,Math.ceil(box.height)+25) }
  if (name==='review-scroll' && clip) Object.assign(clip,{y:0,height})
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
const go=()=>btn('调拨').click()
const editor=el('.alloc-editor:visible')
async function views() {
  await open('finished')
  await shot('list',null)
  await open()
  assert.deepEqual(await subtotals(),['小计 3','小计 4'])
  assert.match(await ui('[data-summary] span:last-child').innerText(),/合计调拨\s*10\s*张/)
  console.log('宽屏三栏',await checkColumns(dialog))
  console.log(id, await summary(), JSON.stringify(await layout()))
  assert.deepEqual(await summary(),[2,2,5,5,10])
  await go()
  await check.waitFor()
  await shot('review',check)
  await check.getByRole('button',{name:'取消',exact:true}).click()
  await ui('[data-add-target]').click()
  await pick(store)
  await shot('target',editor)
}

const modalButton=(modal,name)=>modal.getByRole('button',{name,exact:true})
const editPlace=name=>editor.locator('[data-place]').getByText(name,{exact:true}).click()
const origin=name=>ui('[data-origin="'+name+'"]')
const originTitle=name=>name===factory ? `${name}\n福建石材厂` : name
async function removeTarget(name) {
  const before=await ui('[data-target]').count()
  const current=await note.inputValue()
  await btn('移除'+name).click()
  assert.equal(await el('.t-dialog:visible').count(),1)
  assert.ok(await dialog.isVisible())
  assert.equal(await ui('[data-target]').count(),before-1)
  assert.equal(await ui('[data-target="'+name+'"]').count(),0)
  assert.equal(await note.inputValue(),current)
}
async function pick(name,place=[target,home].includes(name)?'装点猫仓库':'装点猫门店') {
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
const qtyAt=(d,key)=>input(d+'-'+key)
const note=ui('.alloc-destinations .alloc-note textarea')
const homeNote='同车分批，按地点核对', factoryNote='已购买和未购买分别清点'
async function expectOrigin(name,address,values,empty) {
  assert.equal(await ui('[data-current-origin]').getAttribute('data-current-origin'),name)
  assert.equal(await ui('.entry-heading h3').innerText(),originTitle(name))
  assert.ok((await ui('.entry-heading .site-address').innerText()).includes(address))
  const stock = ui('.alloc-stock')
  assert.doesNotMatch(await ui('.alloc-origin').innerText(),/购买状态|供货方/)
  assert.equal(await stock.count(),name===factory?2:1)
  const rows=await stock.locator('[data-stock-row]').evaluateAll(items=>items.map(item=>({
    kind:item.querySelector('[data-purchase-status]').textContent.trim(),
    labels:[...item.querySelectorAll('dt')].map(dt=>dt.innerText),
    amounts:[...item.querySelectorAll('dd')].map(dd=>Number(dd.innerText))
  })))
  for(const row of rows) assert.deepEqual(row.labels,['总库存','锁定库存','可售库存'])
  assert.deepEqual(rows.map(r=>r.kind),name===factory ? ['已购买','未购买'] : ['已购买'])
  const totals=[0,1,2].map(i=>rows.reduce((n,r)=>n+r.amounts[i],0))
  const byStatus=['已购买','未购买'].map(kind=>rows.reduce((n,r)=>n+(r.kind===kind?r.amounts[2]:0),0))
  assert.deepEqual([...totals,...byStatus],values)
  const heading = ui('.entry-heading')
  assert.deepEqual(await heading.locator('.local-stock > span').allInnerTexts(),['当前库存'])
  assert.deepEqual(await heading.locator('.stock').allTextContents(),[values[0]+'张'])
  assert.doesNotMatch(await heading.innerText(),/锁定库存|可售库存/)
  assert.equal(await origin(name).locator('.option-meta').innerText(),'可调拨 '+values[2])
  assert.equal(await ui('.alloc-destinations [data-add-target]').count(),1)
  assert.equal(await ui('.alloc-destinations .t-empty').count(),empty?1:0)
  if (empty) assert.equal((await ui('.alloc-destinations .t-empty').innerText()).trim(),'暂无调入地点')
  assert.equal(await ui('.alloc-incoming').count(),empty?0:1)
  assert.equal(await ui('textarea').count(),1)
  assert.ok(await note.isVisible())
}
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
  for(const [i,value] of [homeNote,factoryNote,factoryNote,factoryNote,homeNote].entries()) {
    const saved = await el('[data-change-note="'+i+'"]').innerText()
    assert.equal(saved,'备注：'+value)
  }
}
async function checkAllocation() {
  await open('finished/transfer')
  await expectOrigin(home,'锦程物流园',[8,2,6,6,0],true)
  await shot('blank')
  await note.fill(homeNote)
  await ui('[data-add-target]').click()
  await editPlace('装点猫仓库')
  await editor.locator('[data-site] input').click()
  await el('.t-select__list:visible').getByText(target,{exact:true}).waitFor()
  assert.equal(await el('.t-select__list:visible').getByText(home,{exact:true}).count(),0)
  await selectOption(target)
  await modalButton(editor,'取消').click()
  await add(target)
  await qtyAt(1,0).fill('2')
  assert.deepEqual(await summary(),[1,1,2,0,2])
  await expectOrigin(home,'锦程物流园',[8,2,6,6,0],false)
  assert.equal(await note.inputValue(),homeNote)
  await origin(factory).click()
  await expectOrigin(factory,'海禾石材园',[25,3,22,4,18],true)
  assert.equal(await note.inputValue(),'')
  await note.fill(factoryNote)
  assert.equal(await ui('[data-target]').count(),0)
  await add(target)
  await qtyAt(2,2).fill('2')
  await qtyAt(2,3).fill('2')
  assert.deepEqual(await summary(),[2,1,4,2,6])
  await add(second)
  await qtyAt(3,3).fill('3')
  assert.equal(await qtyAt(3,2).inputValue(),'')
  assert.equal(await qtyAt(3,3).inputValue(),'3')
  assert.deepEqual(await summary(),[2,2,4,5,9])
  await expectOrigin(factory,'海禾石材园',[25,3,22,4,18],false)
  assert.equal(await note.inputValue(),factoryNote)
  await origin(store).click()
  await expectOrigin(store,'云锦家居广场',[2,0,2,2,0],true)
  assert.equal(await note.inputValue(),'')
  await note.fill('门'.repeat(200))
  assert.equal(await note.inputValue(),'门'.repeat(200))
  await note.fill('不参与调出的门店')
  assert.equal(await ui('[data-target]').count(),0)
  await origin(home).click()
  assert.equal(await ui('[data-target]').count(),1)
  await add(second)
  await qtyAt(4,0).fill('1')
  assert.deepEqual(await summary(),[2,2,5,5,10])
  assert.equal(await note.inputValue(),homeNote)
  await shot('center')
  assert.equal(await qtyAt(1,0).inputValue(),'2')
  await note.fill('')
  assert.equal(await note.inputValue(),'')
  await note.fill(homeNote)
  await qtyAt(1,0).fill('6')
  await ui('[data-invalid]').waitFor()
  assert.ok(await btn('调拨').isDisabled())
  await shot('overflow')
  for (const height of [desktop.height,808]) {
    await page.setViewportSize({...desktop,height})
    await ready()
    assert.ok(await ui('.alloc-destinations, .alloc-scroll').evaluateAll(nodes=>nodes.every(e=>e.scrollHeight<=e.clientHeight+1)),'超限时两处调入和备注应完整显示 '+height)
    assert.equal(await ui('.alloc-amount .error,.alloc-amount [role="alert"]').count(),0)
    await assertAssigned('7 / 6')
    assert.equal(await origin(home).locator('.alloc-error').innerText(),'数量超限')
    assert.equal(await qtyAt(1,0).getAttribute('aria-invalid'),'true')
    assert.equal(await qtyAt(4,0).getAttribute('aria-invalid'),'false')
    assert.equal(await ui('.batch .alloc-error').count(),0)
  }
  await page.setViewportSize(desktop)
  await origin(factory).click()
  assert.match(await origin(home).innerText(),/数量超限/)
  assert.ok(await btn('调拨').isDisabled())
  assert.equal(await qtyAt(3,3).inputValue(),'3')
  assert.equal(await note.inputValue(),factoryNote)
  await origin(home).click()
  await qtyAt(1,0).fill('2')
  await go()
  await check.waitFor()
  assert.deepEqual(await check.locator('[data-after]').allInnerTexts(),['6','4','6','4'])
  assert.equal(await check.locator('[data-leg]').count(),5)
  assert.equal(await check.locator('[data-check="'+home+'"] [data-leg]').count(),2)
  assert.equal(await check.locator('[data-check="'+factory+'"] [data-leg]').count(),3)
  await checkReviewFrame()
  await modalButton(check,'取消').click()
  await dialog.waitFor()
  assert.deepEqual(await summary(),[2,2,5,5,10])
  assert.equal(await note.inputValue(),homeNote)
  await origin(factory).click()
  assert.equal(await note.inputValue(),factoryNote)
  await go()
  await modalButton(check,'确认调拨').click()
  await check.waitFor({state:'hidden'})
  await checkDistribution()
  console.log('08 位置库存、可售拆分、标准空态、各来源备注及变动记录、双向分配、超限、二次确认返回、调拨后分布及锁定明细通过')
}

async function checkEdges(){
  await open('finished')
  const action=sku=>el('[data-actions="'+sku+'"] [data-list-transfer]')
  assert.deepEqual(await el('[data-actions="C100826"] a').allInnerTexts(),['详情','入库','出库','调拨'])
  for(const key of ['C100865','C100887']) assert.equal(await action(key).getAttribute('aria-disabled'),'true')
  await action('C100826').click()
  await ui('[data-origin]').first().waitFor()
  assert.deepEqual(await ui('.site-browser [data-origin]').evaluateAll(rows=>rows.map(r=>r.dataset.origin)),[home,store,factory])
  assert.equal(await ui('.site-browser [data-add-target], .site-browser a, .site-browser input').count(),0)
  assert.equal(await ui('.alloc-destinations [data-add-target]').count(),1)
  assert.deepEqual(await ui('.option-meta').allInnerTexts(),['可调拨 6','可调拨 2','可调拨 22'])
  assert.deepEqual(await summary(),[0,0,0,0,0])
  await ready()
  const totalsBox=await ui('[data-summary]').boundingBox()
  await go()
  const toast=el('.t-message:visible').filter({hasText:'请添加调入地点'})
  await toast.waitFor()
  await shot('toast',null)
  assert.equal(await el('.t-message:visible').count(),1)
  assert.equal(await ui('.batch .alloc-error').count(),0)
  assert.doesNotMatch(await dialog.innerText(),/请添加调入地点/)
  assert.deepEqual(await ui('[data-summary]').boundingBox(),totalsBox)
  await toast.waitFor({state:'hidden',timeout:6500})
  assert.deepEqual(await summary(),[0,0,0,0,0])
  console.log('未添加调入地点时仅显示一条 Toast，汇总位置不变')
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
  await page.getByText('暂无其他可选的调入地点',{exact:true}).waitFor()
  assert.equal(await el('.t-select__list:visible').getByText(home,{exact:true}).count(),0)
  assert.equal(await el('.t-select__list:visible').getByText(target,{exact:true}).count(),0)
  await editor.locator('[data-site] input').click()
  await pick(store)
  await modalButton(editor,'确认添加').click()
  assert.equal(await ui('[data-target] button').count(),2)
  assert.equal(await ui('[aria-label^="更换"]').count(),0)
  await removeTarget(store)
  assert.deepEqual(await summary(),[1,1,2,0,2])
  await add(second)
  await qtyAt(3,0).fill('4')
  assert.deepEqual(await summary(),[1,2,6,0,6])
  await go()
  assert.equal(await check.locator('[data-check]').count(),1)
  assert.equal(await check.locator('[data-receiver]').count(),2)
  assert.deepEqual(await check.locator('[data-after]').allInnerTexts(),['2','4'])
  await modalButton(check,'取消').click()
  assert.equal(await qtyAt(3,0).inputValue(),'4')
  await origin(factory).click()
  await add(target)
  await qtyAt(4,2).fill('1')
  await origin(home).click()
  await removeTarget(second)
  assert.equal(await qtyAt(1,0).inputValue(),'2')
  await assertAssigned('2 / 6')
  assert.deepEqual(await summary(),[2,1,3,0,3])
  await note.fill('仅中心仓备注')
  await go()
  assert.equal(await check.locator('[data-leg]').count(),2)
  await checkReviewFrame()
  assert.deepEqual(await check.locator('[data-after]').allInnerTexts(),['3','3'])
  await modalButton(check,'取消').click()
  await removeTarget(target)
  assert.equal(await ui('[data-target]').count(),0)
  await expectOrigin(home,'锦程物流园',[8,2,6,6,0],true)
  assert.equal(await note.inputValue(),'仅中心仓备注')
  await origin(factory).click()
  assert.equal(await note.inputValue(),'')
  assert.equal(await qtyAt(4,2).inputValue(),'1')
  assert.deepEqual(await summary(),[1,1,1,0,1])
  await btn('取消').click()
  assert.deepEqual(await totals(),[35,5,30])
  console.log('同址拦截、重复地点过滤、单调出多调入、多调出单调入、输入与清空、直接移除与其他来源隔离通过')
}
const visibleTargets=(modal=dialog)=>modal.locator('[data-target]').evaluateAll(nodes=>nodes.map(n=>n.dataset.target))
async function expectNewest(names) {
  await ready()
  assert.deepEqual(await visibleTargets(), names)
  const position=await ui('.alloc-scroll').evaluate(list=>{
    const newest=list.querySelector('[data-drop]')
    const rect=newest.getBoundingClientRect(), area=list.getBoundingClientRect()
    return {scroll:list.scrollTop, overflow:list.scrollHeight-list.clientHeight,
      top:rect.top-area.top, bottom:rect.bottom-area.bottom,
      focused:document.activeElement===newest.querySelector('input:not(:disabled)')}
  })
  assert.ok(position.overflow>0 && position.scroll===0 && position.top>=-1 && position.bottom<=1,
    '新增位置应完整显示在可滚动列表顶部 '+JSON.stringify(position))
  assert.ok(position.focused,'聚焦最新添加位置的第一个可录入数量框')
}
async function checkReviewFrame() {
  await check.waitFor()
  await ready()
  const bounds=await check.evaluate(dialog=>{
    const rect=dialog.getBoundingClientRect()
    const nodes=[dialog.closest('.t-dialog__wrap'),dialog,dialog.querySelector('.t-dialog__body'),dialog.querySelector('[data-review]')]
    const footer=dialog.querySelector('.t-dialog__footer').getBoundingClientRect()
    return {
      height:Math.round(rect.height),
      inside:rect.left>=0 && rect.top>=47.5 && rect.right<=innerWidth+1 && rect.bottom<=innerHeight-47.5,
      margins:[rect.top,innerHeight-rect.bottom],
      overflow:nodes.map(el=>[el.scrollWidth-el.clientWidth,el.scrollHeight-el.clientHeight]),
      controls:dialog.querySelector('[data-review]').getBoundingClientRect().bottom<=footer.top+1
    }
  })
  assert.ok(bounds.inside && bounds.controls && bounds.overflow.every(([w,h])=>w<=1&&h<=1),JSON.stringify(bounds))
  assert.ok(Math.abs(bounds.margins[0]-bounds.margins[1])<=1,JSON.stringify(bounds.margins))
  assert.equal(await check.locator('.t-pagination').count(),0)
  assert.equal(await check.locator('table thead').count(),1)
  assert.equal(await check.locator('[data-site-note]').count(),0)
  assert.doesNotMatch(await check.innerText(),/备注|同车分批|已购买和未购买分别清点|分开清点|按调入地点分车装运|不参与调出的门店/)
  return bounds.height
}
const receivers=()=>check.locator('[data-receiver]').evaluateAll(cells=>cells.map(cell=>cell.dataset.receiver))
const sources=()=>check.locator('[data-check]').evaluateAll(groups=>groups.map(group=>group.dataset.check))
const reviewTotals=()=>check.locator('.sums b,.sums strong').allInnerTexts()
const third='福建石材厂 · 水头成品库'

async function addSupplierSite() {
  await ui('[data-add-target]').click()
  await editPlace('供应商')
  await editor.locator('[data-organisation] input').click()
  await selectOption('福建石材厂')
  await editor.locator('[data-site] input').click()
  await selectOption('水头成品库')
  await modalButton(editor,'确认添加').click()
}

const scrollArea=check.locator('.alloc-review-scroll')
async function verifyGroupHover() {
  const cells=check.locator('tbody')
  const colors=()=>cells.evaluateAll(groups=>groups.map(group=>
    [...group.querySelectorAll('th,td')].map(cell=>getComputedStyle(cell).backgroundColor)))
  await page.mouse.move(2,2)
  const rest=await colors()
  async function hover(group,cell) {
    await cell.hover()
    const active=await colors()
    assert.ok(active[group].every((value,i)=>value===active[group][0] && value!==rest[group][i]),'悬停覆盖同一调出地点的全部单元格')
    assert.equal(active[group][0],'rgb(238, 238, 238)','调出组悬停使用浅灰色')
    assert.deepEqual(active[1-group],rest[1-group],'其他调出地点保持原样')
    assert.notEqual(active[group][0],await check.locator('thead').evaluate(el=>getComputedStyle(el).backgroundColor))
  }
  await hover(0,cells.first().locator('th'))
  await hover(0,cells.first().locator('[data-receiver]').last())
  await shot('08-v16',check,cells.first().locator('[data-receiver]').last())
  await hover(1,cells.last().locator('[data-purchase-status]').last())
  await hover(1,cells.last().locator('td.num').last())
  await check.locator('thead').hover()
  assert.deepEqual(await colors(),rest)
  assert.ok(await check.locator('tbody tr + tr td').evaluateAll(cells=>
    cells.length>0 && cells.every(cell=>getComputedStyle(cell).borderTopStyle==='dashed')))
  assert.ok(await cells.evaluateAll(groups=>groups.every(g=>getComputedStyle(g).borderBottomStyle==='solid')))
  console.log('从调出地、调入地和购买状态、数量悬停均只高亮所在调出组，组内短虚线，组间实线')
}
async function verifyScroll(total,rows) {
  const height=await checkReviewFrame()
  assert.equal(height,page.viewportSize().height-96,'超高内容应占满上下各留 48px 后的可用空间')
  assert.equal(await check.locator('[data-leg]').count(),rows)
  const metrics=()=>check.evaluate(d=>{
    const area=d.querySelector('.alloc-review-scroll')
    const box=s=>d.querySelector(s).getBoundingClientRect()
    return {
      y:area.scrollTop, range:area.scrollHeight-area.clientHeight,
      horizontal:area.scrollWidth-area.clientWidth,
      hidden:getComputedStyle(area).scrollbarWidth==='none',
      positions:['.alloc-review-summary','thead','.t-dialog__footer'].map(s=>box(s).top),
      lastBottom:box('tbody:last-of-type tr:last-child').bottom-area.getBoundingClientRect().bottom,
    }
  })
  const start=await metrics()
  assert.ok(start.range>0 && start.hidden && start.horizontal<=1,JSON.stringify(start))
  await scrollArea.hover()
  await page.mouse.wheel(0,start.range+100)
  await page.waitForFunction(()=>{
    const area=document.querySelector('.alloc-review-scroll')
    return area.scrollTop+area.clientHeight>=area.scrollHeight-1
  })
  const end=await metrics()
  assert.ok(end.y>0 && end.lastBottom<=1,JSON.stringify(end))
  assert.deepEqual(end.positions,start.positions,'滚动时商品、合计、表头和底部操作保持原位')
  assert.deepEqual(await reviewTotals(),total)
  await page.mouse.wheel(0,-start.range-100)
  await page.waitForFunction(()=>document.querySelector('.alloc-review-scroll').scrollTop===0)
  assert.deepEqual((await metrics()).positions,start.positions)
  await page.mouse.move(2,2)
}
async function checkLongReview() {
  await page.setViewportSize({width:1440,height:808})
  await page.goto(new URL('confirm-scroll.html',review).href)
  await page.waitForURL('**/index.html?plan=08&layout=stack&sample=confirm-scroll#finished/transfer-mixed')
  const counts=['3','7','20']
  await verifyScroll(counts,15)
  assert.deepEqual(await sources(),[home,store,factory])
  assert.deepEqual(await check.locator('.alloc-blue').allInnerTexts(),['-6 张','-2 张','-12 张'])
  const storeGroup=check.locator('[data-check="'+store+'"]')
  await shot('review-scroll',check,storeGroup.locator('[data-receiver]').first())
  assert.ok(await storeGroup.locator('th,td').evaluateAll(cells=>cells.every(cell=>getComputedStyle(cell).backgroundColor==='rgb(238, 238, 238)')))
  await page.setViewportSize({width:1280,height:960})
  await verifyScroll(counts,15)
  await page.setViewportSize({width:1184,height:680})
  await verifyScroll(counts,15)
  await scrollArea.focus()
  await page.keyboard.press('End')
  await page.waitForFunction(()=>{
    const area=document.querySelector('.alloc-review-scroll')
    return area.scrollTop+area.clientHeight>=area.scrollHeight-1
  })
  const sourceVisible=await scrollArea.evaluate(el=>{
    const label=el.querySelector('tbody:last-child .alloc-review-source').getBoundingClientRect()
    return label.top>=el.querySelector('thead').getBoundingClientRect().bottom && label.bottom<=el.getBoundingClientRect().bottom
  })
  assert.ok(sourceVisible,'较长的调出组滚动到底时仍可核对来源名称和小计')
  await page.setViewportSize({width:1440,height:1350})
  const natural=await checkReviewFrame()
  assert.ok(natural>864 && natural<1254,'明细可完整显示时弹框按实际高度收拢')
  assert.ok(await scrollArea.evaluate(el=>el.scrollHeight===el.clientHeight))
  console.log('长明细 3 处调出、7 处调入、15 条明细，窗口高度 680 / 808 / 960 上下各留 48px，高窗口自然高度',natural)
}

async function checkOriginReview() {
  await page.setViewportSize({width:1440,height:808})
  await page.goto(url+'?plan=08&layout=stack&sample=confirm#finished/transfer-mixed')
  await checkReviewFrame()
  assert.deepEqual(await sources(),[home,factory])
  assert.deepEqual(await reviewTotals(),['2','3','11'])
  // Reproduce the annotated second transfer in the offline draft only.
  await modalButton(check,'确认调拨').click()
  await check.waitFor({state:'hidden'})
  await el('[data-actions="C100826"] [data-list-transfer]').click()
  await origin(home).click()
  await add(target)
  await ui('[data-drop]').first().locator('input').first().fill('2')
  await add(second)
  await ui('[data-drop]').first().locator('input').first().fill('1')
  await origin(target).click()
  await addSupplierSite()
  const quantities=ui('[data-drop]').first().locator('input')
  await quantities.first().fill('1')
  await quantities.last().fill('1')
  await go()
  await checkReviewFrame()
  assert.deepEqual(await sources(),[home,target])
  assert.deepEqual(await reviewTotals(),['2','3','5'])
  assert.deepEqual(await check.locator('tbody th').evaluateAll(cells=>cells.map(cell=>cell.rowSpan)),[2,2])
  assert.deepEqual(await check.locator('.alloc-blue').allInnerTexts(),['-3 张','-2 张'])
  assert.deepEqual(await check.locator('.alloc-review-balance').evaluateAll(cells=>cells.map(cell=>cell.textContent.trim().replace(/\s+/g,' '))),['可调拨 3 0','可调拨 6 6'])
  assert.deepEqual(await receivers(),[target,second,third])
  assert.deepEqual(await check.locator('[data-receiver]').evaluateAll(cells=>cells.map(cell=>cell.rowSpan)),[1,1,2])
  assert.deepEqual(await check.locator('[data-purchase-status]').allInnerTexts(),['已购买','已购买','已购买','未购买'])
  assert.deepEqual(await check.locator('.provider').allInnerTexts(),['福建石材厂'])
  assert.deepEqual(await check.locator('td.num:not([rowspan])').allInnerTexts(),['2','1','1','1'])
  assert.deepEqual(await check.locator('.alloc-review-change :is(span,b)').allInnerTexts(),['6','6','4','5','1','3'])
  assert.deepEqual(await check.locator('[data-after]').allInnerTexts(),['6','5','3'])
  const expected=await check.locator('[data-review]').innerText()
  await page.goto(new URL('confirm.html',review).href)
  await page.waitForURL('**/index.html?plan=08&layout=stack&sample=confirm-origin#finished/transfer-mixed')
  await checkReviewFrame()
  assert.equal(await check.locator('[data-review]').innerText(),expected,'直达稿应与手动录入的确认内容一致')
  assert.ok(await scrollArea.evaluate(e=>e.scrollHeight===e.clientHeight))
  await verifyGroupHover()

  await page.setViewportSize({width:1425,height:860})
  await page.goto(new URL('entry.html',review).href)
  await dialog.waitFor()
  assert.equal(await btn('确认调拨').count(),0)
  assert.ok(await btn('调拨').isEnabled())
  assert.deepEqual(await summary(),[2,3,4,1,5])
  await assertAssigned('1 / 4','1 / 2')
  await shot('entry-assigned')
  const paid=ui('[data-drop] input').first()
  await paid.fill('5')
  assert.ok(await btn('调拨').isDisabled())
  await paid.fill('1')
  await go()
  await checkReviewFrame()
  assert.equal(await check.locator('[data-review]').innerText(),expected)
  assert.ok(await modalButton(check,'确认调拨').isEnabled())
  await modalButton(check,'取消').click()
  await dialog.waitFor()
  assert.deepEqual(await summary(),[2,3,4,1,5])
  assert.equal(await paid.inputValue(),'1')
  console.log('录入主按钮显示「调拨」，超量时禁用，下一步显示「确认调拨」，取消后数量保留')
  console.log('调出 3 + 2 张，整批 5 张。厦门周转仓同时调入和调出各 2 张，库存保持 6 张')
}

async function checkCompactReview() {
  await open('finished/transfer-mixed',{width:1745,height:808},'stack')
  const originalNote=await note.inputValue()
  await addSupplierSite()
  await qtyAt(5,2).fill('1')
  assert.deepEqual(await summary(),[2,3,6,5,11])
  await go()
  const names=[target,second,target,second,third]
  const height=await checkReviewFrame()
  assert.deepEqual(await sources(),[home,factory])
  assert.deepEqual(await receivers(),names)
  assert.deepEqual(await reviewTotals(),['2','3','11'])
  assert.deepEqual(await check.locator('[data-after]').allInnerTexts(),['6','4','6','4','1'])
  assert.deepEqual(await check.locator('.alloc-blue').allInnerTexts(),['-3 张','-8 张'])
  assert.deepEqual(await check.locator('.alloc-review-balance').evaluateAll(cells=>cells.map(cell=>cell.innerText.match(/\d+/g))),[['6','3'],['22','14']])
  assert.equal(await check.locator('[data-leg]').count(),6)
  assert.equal(await check.locator('[data-purchase-status]').count(),6)
  assert.equal(await check.locator('.provider').count(),2)
  assert.ok(await scrollArea.evaluate(el=>el.scrollHeight===el.clientHeight))
  assert.ok(height<=620,'三处调入应在一屏内紧凑展示，高度 '+height)
  console.log('08-B 三处调入、六条明细、合计 11 张，确认弹窗高度',height)
  await page.setViewportSize({width:1024,height:728})
  await checkReviewFrame()
  assert.deepEqual(await receivers(),names)
  await page.setViewportSize({width:1024,height:580})
  await verifyScroll(['2','3','11'],6)
  assert.deepEqual(await receivers(),names)
  await page.setViewportSize(desktop)
  assert.equal(await checkReviewFrame(),height)
  assert.ok(await scrollArea.evaluate(el=>el.scrollHeight===el.clientHeight))
  assert.deepEqual(await receivers(),names)
  await modalButton(check,'取消').click()
  assert.equal(await note.inputValue(),originalNote)
  assert.equal(await qtyAt(5,2).inputValue(),'1')
  console.log('较矮窗口仅滚动明细，表头和整批合计固定，取消后保留备注和数量')
  for (const place of [home,store]) {
    await add(place)
    await ui('[data-drop]').first().locator('input').last().fill('1')
  }
  await go()
  await checkReviewFrame()
  assert.ok(await scrollArea.evaluate(el=>el.scrollHeight===el.clientHeight),'窗口够高时应随数据展开，不限制为原先的 420px')
  assert.equal(await check.locator('[data-leg]').count(),8)
  assert.deepEqual(await reviewTotals(),['2','5','13'])
  assert.deepEqual(await receivers(),[...names,home,store])
  await modalButton(check,'取消').click()
  assert.equal(await note.inputValue(),originalNote)
  console.log('五处调入明细自动撑开，全部可见')
}

async function checkNewestStack() {
  await open('finished/transfer-mixed',{width:1745,height:808},'stack')
  await ui('.alloc-incoming[data-layout="stack"]').waitFor()
  assert.deepEqual(await visibleTargets(),[second,target])
  const originalNote=await note.inputValue()
  await add(store)
  await expectNewest([store,second,target])
  await shot('newest')
  await page.keyboard.press('1')
  assert.deepEqual(await subtotals(),['小计 1','小计 3','小计 4'])
  assert.deepEqual(await summary(),[2,3,6,5,11])
  await origin(home).click()
  assert.deepEqual(await visibleTargets(),[second,target])
  await origin(factory).click()
  assert.deepEqual(await visibleTargets(),[store,second,target])
  await removeTarget(target)
  await add(target)
  await expectNewest([target,store,second])
  assert.deepEqual(await subtotals(),['小计 0','小计 1','小计 3'])
  assert.equal(await note.inputValue(),originalNote)
  console.log('08-B 新增和重新添加均置顶，输入自动聚焦，切换调出位置后原顺序、数量和备注保留')
}
async function checkAnnotatedViews() {
  const left=modal=>modal.locator('.option-meta > span:first-child').allInnerTexts()
  const inventoryUnits=async modal=>{
    for (const selector of ['.overall','.local-stock','.sums span:last-child']) {
      assert.match(await modal.locator(selector).innerText(),/张$/)
    }
  }
  const viewport={width:1440,height:808}
  await open('finished',viewport)
  const first=el('[data-actions="C100826"]')
  await first.getByText('入库',{exact:true}).click()
  const receipt=el('.receipt-dialog:visible')
  await receipt.waitFor()
  assert.deepEqual(await left(receipt),['当前库存 8','当前库存 2','当前库存 25'])
  await inventoryUnits(receipt)
  await shot('receipt',receipt)
  await modalButton(receipt,'取消').click()
  await first.getByText('出库',{exact:true}).click()
  const issue=el('.list-issue-dialog:visible')
  await issue.waitFor()
  assert.deepEqual(await left(issue),['可出库 6','可出库 2','可出库 22'])
  await inventoryUnits(issue)
  await shot('issue',issue)
  await modalButton(issue,'取消').click()
  await first.getByText('详情',{exact:true}).click()
  await el('[data-transfer="'+home+'"][data-source="0"]').click()
  assert.equal(await el('.transfer-preview:visible #transfer-limit').innerText(),'/6（可调拨数）')
  await open('finished/transfer',viewport)
  await assertAssigned('0 / 6')
  const initial=await checkColumns(dialog)
  assert.ok(initial.listHeight>=200,JSON.stringify(initial))
  await shot('blank-compact')
  assert.deepEqual(await ui('.option-meta').allInnerTexts(),['可调拨 6','可调拨 2','可调拨 22'])
  await inventoryUnits(dialog)
  await add(target)
  await qtyAt(1,0).focus()
  assert.equal(await qtyAt(1,0).getAttribute('placeholder'),'请输入调拨数量')
  await assertAssigned('0 / 6')
  assert.deepEqual(await checkColumns(dialog),initial)
  await shot('single')
  await qtyAt(1,0).fill('2')
  await add(second)
  await assertAssigned('2 / 6')
  const addresses=ui('.alloc-incoming .site-address')
  assert.equal(await addresses.count(),2)
  for (const address of await addresses.all()) {
    assert.match(await address.innerText(),/厦门市/)
    assert.equal(await address.innerText(),await address.getAttribute('title'))
  }
  await qtyAt(2,0).fill('4')
  await assertAssigned('6 / 6')
  await qtyAt(2,0).fill('')
  await assertAssigned('2 / 6')
  console.log('三个弹框左侧文案及单位、详情调拨后缀、共享可调拨上限与合计更新通过')
  await note.fill(homeNote)
  const before=await checkColumns(dialog)
  await add(store)
  await ready()
  const after=await checkColumns(dialog)
  assert.deepEqual(after,before)
  assert.equal(await note.inputValue(),homeNote)
  assert.equal(await ui('.alloc-scroll [data-drop]').count(),3)
  await expectNewest([store,second,target])
  await qtyAt(3,0).fill('3')
  assert.deepEqual(await summary(),[1,2,5,0,5])
  assert.doesNotMatch(await dialog.innerText(),/本处调出/)
  assert.equal(await origin(home).locator('.option-amount').innerText(),'-5')
  assert.deepEqual(await subtotals(),['小计 3','小计 0','小计 2'])
  await origin(factory).click()
  assert.deepEqual((await checkColumns(dialog)).widths,initial.widths)
  assert.equal(await note.inputValue(),'')
  assert.equal(await ui('.alloc-blank').count(),1)
  await origin(home).click()
  assert.equal(await qtyAt(3,0).inputValue(),'3')
  assert.equal(await note.inputValue(),homeNote)
  await qtyAt(2,0).fill('1')
  assert.deepEqual(await summary(),[1,3,6,0,6])
  assert.deepEqual(await visibleTargets(),[store,second,target])
  await checkColumns(dialog)
  assert.equal(await ui('.alloc-title .site-count').innerText(),'3 处')
  await shot('three')
}
async function checkStockPresentation(){
  const stockStyle=card=>card.evaluate(e=>{
    const style=(node,keys)=>keys.map(k=>getComputedStyle(node)[k])
    const cell=['fontFamily','fontSize','fontWeight','lineHeight','color','textAlign','paddingTop','paddingRight']
    const rows=[...e.parentElement.querySelectorAll('[data-stock-row]')]
    const typography=cell.slice(0,5)
    return {
      spacing:(()=>{
        const scope=e.closest('.split-receipt')
        const rect=query=>scope.querySelector(query).getBoundingClientRect()
        const header=rect('header'), title=rect('.entry-heading'), stock=e.getBoundingClientRect()
        const field=rect('.entry-field.full-line')
        const label=rect('.entry-field.full-line > span'), area=rect('.entry-field.full-line textarea')
        const prior=rect('.issue-field,.alloc-blank,.alloc-incoming')
        return [title.top-header.bottom,stock.top-title.bottom,
          field.top-prior.bottom,area.top-label.bottom,area.left-label.left,area.height].map(Math.round)
      })(),
      noteLabel:style(e.closest('.split-receipt').querySelector('.entry-field.full-line > span'),cell),
      box:style(e,['backgroundColor','borderRadius','paddingTop','paddingRight','paddingBottom','paddingLeft']),
      labels:[...e.querySelectorAll('thead th:not(:first-child), dt')].map(n=>[n.innerText,style(n,typography)]),
      rows:rows.map(row=>[
        row.querySelector('.purchase-info').textContent.replace(/\s/g,''),
        ...[...row.querySelectorAll('td,dd')].map(n=>[n.innerText,style(n,typography)])
      ])
    }
  })
  const stock=ui('.alloc-stock')
  for(const viewport of [{width:1184,height:808},desktop]){
    await open('finished/issue',viewport)
    const issue=el('.list-issue-dialog:visible')
    const card=issue.locator('.issue-stock')
    await card.waitFor()
    const one=await stockStyle(card)
    await issue.locator('[data-location="'+factory+'"]').click()
    const mixed=await stockStyle(card)
    console.log('对照出库留白和备注',viewport.height,one.spacing)
    await open('finished/transfer',viewport)
    assert.deepEqual(await stockStyle(stock.first()),one)
    assert.equal(await stock.count(),1)
    assert.doesNotMatch(await stock.innerText(),/未购买/)
    await origin(factory).click()
    assert.equal(await stock.count(),2)
    assert.deepEqual(await stockStyle(stock.first()),mixed)
    const [paid,unpaid]=await stock.evaluateAll(cards=>cards.map(e=>e.getBoundingClientRect().toJSON()))
    assert.ok(unpaid.top-paid.bottom>=12 && unpaid.x===paid.x && unpaid.width===paid.width)
    assert.deepEqual(await stock.locator('[data-purchase-status]').allInnerTexts(),['已购买','未购买'])
  }
  assert.deepEqual(await stock.locator('dd').allInnerTexts(),['5','1','4','20','2','18'])
  assert.equal(await stock.locator('.provider').innerText(),'福建石材厂')
  await shot('factory')
  // Transfer all sellable unpurchased inventory. The two reserved units still belong here.
  await add(target)
  await qtyAt(1,3).fill('18')
  await go()
  await modalButton(check,'确认调拨').click()
  await check.waitFor({state:'hidden'})
  await el('[data-actions="C100826"] [data-list-transfer]').click()
  await origin(factory).click()
  await expectOrigin(factory,'海禾石材园',[7,3,4,4,0],true)
  assert.deepEqual(await stock.locator('dd').allInnerTexts(),['5','1','4','2','2','0'])
  await add(target)
  await assertAssigned('0 / 4','0 / 0')
  assert.ok(await qtyAt(1,3).isDisabled())
  console.log('调拨按购买状态分块，库存数值和备注与出库一致，锁定数量禁止调出')
}
async function checkLocked(){
  await open('finished/transfer')
  await add(target)
  await qtyAt(1,0).fill('6')
  await go()
  await modalButton(check,'确认调拨').click()
  await check.waitFor({state:'hidden'})
  await el('[data-actions="C100826"] [data-list-transfer]').click()
  await origin(home).waitFor()
  assert.equal(await ui('.site-browser [data-origin]').count(),4)
  assert.ok(await origin(home).isDisabled())
  assert.equal(await origin(home).locator('.option-meta').innerText(),'可调拨 0')
  assert.equal(await origin(target).locator('.option-meta').innerText(),'可调拨 6')
  assert.equal(await origin(target).getAttribute('aria-current'),'true')
  await el('.t-message:visible').filter({hasText:'调拨成功'}).waitFor({state:'hidden',timeout:6500})
  await shot('locked')
  console.log('可售库存耗尽后，仍有锁定库存的原位置保留且不可调出')
}
async function checkTenant(){
  await open('parts/transfer-mixed')
  assert.deepEqual(await summary(),[2,2,3,5,8])
  assert.deepEqual(await ui('.alloc-stock [data-purchase-status]').allInnerTexts(),['未购买'])
  assert.deepEqual(await ui('.alloc-stock dd').allInnerTexts(),['50','8','42'])
  assert.deepEqual(await ui('.entry-heading .local-stock > span').allInnerTexts(),['当前库存'])
  assert.deepEqual(await ui('.entry-heading .stock').allTextContents(),['50套'])
  const single=await checkColumns(dialog)
  const width=(await dialog.boundingBox()).width
  assert.equal(single.widths[2],Math.round(514+Math.min(22,desktop.width*.0145)))
  assert.ok(width<1100,'单数量框规格收窄弹窗')
  console.log('单数量框规格',width,single.widths)
  assert.deepEqual(await subtotals(),['小计 3','小计 2'])
  assert.match(await ui('[data-summary] span:last-child').innerText(),/合计调拨\s*8\s*套/)
  await shot('parts')
  await open('parts')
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
  assert.equal(await check.locator('[data-check]').count(),1)
  assert.equal(await check.locator('[data-receiver]').count(),2)
  for (const i of [1,2]) assert.ok((await check.innerText()).includes('光华路 '+i+' 号'))
  await modalButton(check,'取消').click()
  const addresses=await ui('.alloc-place-info .site-address').allTextContents()
  assert.ok(addresses[0].includes('光华路 2 号') && addresses[1].includes('光华路 1 号'))
  await removeTarget('悦居家居 · 其他 2')
  assert.ok((await ui('.alloc-place-info .site-address').innerText()).includes('光华路 1 号'))
  assert.deepEqual(await summary(),[1,1,1,0,1])
  console.log('配件调拨、同一租户的两个独立手填地址与移除隔离通过')
}

async function checkColumns(modal) {
  assert.match(await modal.locator('.browser-heading h3').innerText(),/^调出地点/)
  assert.match(await modal.locator('.alloc-title h3').innerText(),/^调入地点/)
  assert.equal((await modal.locator('[data-add-target]').innerText()).trim(),'添加调入地点')
  const layout=await modal.evaluate(d=>{
    const rect=q=>d.querySelector(q).getBoundingClientRect()
    const left=rect('.site-browser'), middle=rect('.alloc-origin'), right=rect('.alloc-destinations')
    const heading=rect('.entry-heading'), targets=rect('.alloc-title'), add=rect('[data-add-target]')
    const list=rect('.alloc-blank,.alloc-incoming'), note=rect('.alloc-note')
    return {
      widths:[left.width,middle.width,right.width].map(Math.round),
      titles:[rect('.browser-heading').top,heading.top,targets.top].map(Math.round),
      separate:left.right<=middle.left+1 && middle.right<=right.left+1 && right.width>middle.width && middle.width>left.width,
      inside:add.right<=right.right+1 && list.left>=right.left && list.top>=targets.bottom &&
        note.left===targets.left && note.right<=right.right+1 && note.top>list.bottom && note.bottom<=right.bottom+1,
      listHeight:Math.round(list.height)
    }
  })
  assert.equal(new Set(layout.titles).size,1,JSON.stringify(layout))
  assert.ok(layout.separate && layout.inside,JSON.stringify(layout))
  const [list,detail,targets]=layout.widths
  const paired=await modal.locator('.alloc-destinations.alloc-paired').count()>0
  assert.ok(detail/(list+detail+targets)<0.30,JSON.stringify(layout.widths))
  // At 1024px the destination panel uses its single-column fallback. Preserve the pre-copy layout.
  if (paired && page.viewportSize().width===1024) {
    assert.deepEqual(layout.widths,[179,234,449],'窄屏下切换排版应保持原三栏宽度')
  } else {
    assert.ok(targets>detail*(paired?2:1.8)-12,JSON.stringify(layout.widths))
  }
  assert.ok(targets<=(paired?600:536),'按数量框限制调入区域宽度 '+JSON.stringify(layout.widths))
  assert.ok(await modal.evaluate(d=>{
    const box=d.getBoundingClientRect()
    const gap=innerWidth<=991?16:48
    return box.left>=gap-1 && box.right<=innerWidth-gap+1
  }),'调拨弹窗左右需留出标准边距')
  assert.doesNotMatch(await modal.innerText(),/本处调出|购买状态\s*\/\s*供货方/)
  assert.equal(await modal.locator('.alloc-place-info svg:not(button svg), .alloc-place-icon').count(),0)
  const dimensions=await modal.locator('[data-drop]').evaluateAll(drops=>drops.map((drop,index)=>{
    const mode=drop.parentElement.dataset.layout
    const row=drop.getBoundingClientRect()
    const style=getComputedStyle(drop)
    const rect=selector=>drop.querySelector(selector).getBoundingClientRect()
    const name=rect('.alloc-strong'), address=rect('.site-address'), fields=rect('.alloc-quantities')
    const subtotal=rect('.alloc-subtotal'), remove=rect('button')
    const prior=drops[index-1]?.getBoundingClientRect()
    const inputs=[...drop.querySelectorAll('.alloc-amount .t-input')]
    const within=box=>box.left>=row.left-1 && box.right<=row.right+1 && box.top>=row.top-1 && box.bottom<=row.bottom+1
    const grouped=mode==='pair' ? (parseFloat(style.borderWidth)===1 &&
      (!prior || row.left-prior.right>=12 || row.top-prior.bottom>=12)) :
      mode==='stack' ? (style.backgroundColor!=='rgba(0, 0, 0, 0)' && (!prior || row.top-prior.bottom>=12)) :
      (style.borderBottomStyle==='solid' && parseFloat(style.borderBottomWidth)===1 && (!prior || row.top>=prior.bottom-1))
    return {
      mode, grouped,
      aligned:Math.abs(name.left-address.left)<1 && subtotal.right<=remove.left+1 && name.right<=subtotal.left+1,
      separate:address.top>=name.bottom-1 && (fields.top-address.bottom>=10 || fields.left-address.right>=5) &&
        [name,address,fields,subtotal,remove].every(within),
      widths:inputs.map(ctrl=>ctrl.getBoundingClientRect().width),
      actions:[...drop.querySelectorAll('button')].map(btn=>btn.getAttribute('aria-label'))
    }
  }))
  for (const item of dimensions) {
    assert.ok(item.grouped,'调入位置应有独立边界 '+JSON.stringify(item))
    assert.ok(item.aligned && item.separate,'名称、地址、数量、小计与操作不重叠 '+JSON.stringify(item))
    assert.ok(item.widths.length && item.widths.every(w=>w>=216 && w<=256),JSON.stringify(item))
    assert.equal(item.actions.length,1)
    assert.match(item.actions[0],/^移除/)
  }
  return layout
}

const modes = [['pair','A 并排对照'],['stack','B 上下分组'],['table','C 明细表格']]
async function switchLayout(move,mode) {
  await el('nav a[data-layout="'+mode+'"]').click()
  await move.locator('.alloc-incoming[data-layout="'+mode+'"]').waitFor()
  assert.equal(await el('nav a[aria-current]').getAttribute('data-layout'),mode)
  await ready()
}
async function compareLayouts(move) {
  const crops=[]
  const warehouse=move.locator('[data-origin="'+home+'"]')
  const supplier=move.locator('[data-origin="'+factory+'"]')
  const area=move.locator('.alloc-destinations')
  const firstBox=await move.boundingBox()
  for (const [mode,label] of modes) {
    await switchLayout(move,mode)
    assert.deepEqual(await move.boundingBox(),firstBox)
    for(const [src,count] of [[warehouse,2],[supplier,4]]) {
      await src.click()
      await ready()
      await checkColumns(move)
      assert.equal(await move.locator('[data-amount]').count(),count)
      const list=move.locator('.alloc-incoming')
      const size=await list.evaluate(e=>[e.clientWidth,e.clientHeight,e.scrollWidth,e.scrollHeight])
      console.log(label,count,size)
      assert.ok(size[2]<=size[0]+1 && size[3]<=size[1]+1,'两处调入应完整显示 '+JSON.stringify(size))
      const box=await area.boundingBox(), noteBox=await area.locator('.alloc-note').boundingBox()
      const clip={ x:Math.floor(box.x+20),y:Math.floor(box.y),width:Math.ceil(box.width-18),height:Math.ceil(noteBox.y-box.y-14) }
      const png=await page.screenshot({clip,animations:'disabled',caret:'hide'})
      crops.push({label,count,src:'data:image/png;base64,'+png.toString('base64')})
      if(count===4) await shot('08-'+mode,move)
    }
  }
  const noteBox=move.locator('.alloc-note textarea')
  const qty=move.locator('[data-amount="alloc-2-2"] input')
  await qty.fill('3')
  await noteBox.fill('按调入位置核对数量')
  for (const [mode] of modes) {
    await switchLayout(move,mode)
    assert.equal(await qty.inputValue(),'3')
    assert.equal(await noteBox.inputValue(),'按调入位置核对数量')
    assert.equal(await move.locator('.entry-heading h3').innerText(),originTitle(factory))
    assert.deepEqual(await move.locator('[data-summary] b,[data-summary] strong').allInnerTexts(),['2','2','6','5','11'])
    assert.ok((await el('.open').getAttribute('href')).endsWith((mode==='pair'?'':'&layout='+mode)+'#finished/transfer-mixed'))
  }
  await qty.fill('5')
  for (const [mode] of modes) {
    await switchLayout(move,mode)
    assert.equal(await move.locator('[data-invalid]').count(),1)
    assert.ok(await move.getByRole('button',{name:'调拨',exact:true}).isDisabled())
    assert.equal(await qty.inputValue(),'5')
    assert.deepEqual(await visibleTargets(move),[second,target])
    assert.equal(await move.locator('[data-drop="2"] .alloc-subtotal b').innerText(),'7')
    assert.equal(await move.locator('.alloc-amount .error').count(),0)
    assert.equal(await qty.getAttribute('aria-invalid'),'true')
    assert.equal(await move.locator('[data-assigned="2"] .over-limit').innerText(),'5')
  }
  await switchLayout(move,'pair')
  await qty.fill('2')
  await noteBox.fill('已购买和未购买的货品分开清点')
  await layoutSheet(crops)
}

// Present the same two sources in each layout at the original pixel scale.
async function layoutSheet(crops) {
  const sheet=await context.newPage()
  await sheet.setViewportSize({width:1874,height:900})
  await sheet.setContent(`<!doctype html><meta charset="utf-8"><style>
    *{box-sizing:border-box}body{margin:0;font:16px/24px "PingFang SC","Microsoft YaHei",sans-serif;color:#20242c;background:#f4f5f7}
    main{display:grid;grid-template-columns:repeat(3,1fr);gap:1px;background:#e3e5eb}
    section{background:white;padding:24px 21px 4px}h2{font-size:19px;line-height:28px;margin:0 0 24px}
    img{display:block;max-width:100%}h3{font-weight:400;color:#717784;font-size:14px;margin:0 0 10px}
    h3:not(:first-of-type){padding-top:20px;border-top:1px solid #e3e5eb}
  </style><main>${modes.map(([,label])=>`<section><h2>${label}</h2>${crops.filter(c=>c.label===label).map(c=>
    `<h3>${c.count===2?'装点猫中心仓 · 仅已购买':'福建石材厂仓库 · 已购买与未购买'}</h3><img src="${c.src}">`).join('')}</section>`).join('')}</main>`)
  await sheet.locator('main').screenshot({path:fileURLToPath(new URL('layouts.png',review))})
  const {width,height}=await sheet.locator('main').boundingBox()
  shots.layouts=[Math.ceil(width),Math.ceil(height),'调入位置排版对照']
  await sheet.close()
}

async function checkEntry() {
  await page.setViewportSize({width:1184,height:860})
  await page.goto(new URL('compare.html#08',review).href)
  assert.deepEqual(await el('nav a').allInnerTexts(),modes.map(([,label])=>label))
  assert.equal(await el('.plan').innerText(),'08 按调出位置分配')
  const panel=page.frameLocator('iframe')
  const move=panel.locator('.allocation-dialog:visible')
  await move.locator('[data-plan="'+id+'"]').waitFor()
  await move.locator('[data-summary] strong').filter({hasText:'10'}).waitFor()
  assert.equal(await el('.open').getAttribute('href'),'index.html?plan='+id+'#finished/transfer-mixed')
  assert.deepEqual(await move.locator('[data-summary] b').allInnerTexts(),['2','2','5','5'])
  await move.evaluate(async d => {
    await document.fonts.ready
    await Promise.allSettled(document.getAnimations().filter(a=>a.effect?.getComputedTiming().iterations!==Infinity).map(a=>a.finished))
  })
  await shot('compare',null)
  console.log('三栏及调入区域',await checkColumns(move))
  const bounds = await move.boundingBox()
  assert.ok(bounds.y>=50 && bounds.y+bounds.height<=860 && bounds.x>=0 && bounds.x+bounds.width<=1184)
  const overflow=await move.locator('.alloc-body').evaluate(e=>[e.scrollWidth-e.clientWidth,e.scrollHeight-e.clientHeight])
  assert.equal(overflow[0],0)
  const inner=await move.locator('.entry-panel,.alloc-scroll').evaluateAll(es=>es.map(e=>[e.scrollWidth-e.clientWidth,e.scrollHeight-e.clientHeight]))
  assert.ok(!inner.some(([x,y])=>x>1||y>1),id+' 组件内滚动 '+JSON.stringify(inner))
  assert.ok(overflow[1]<=1,id+' 正文滚动 '+overflow[1])
  const controls=await move.evaluate(d=>{
    const rect=q=>d.querySelector(q).getBoundingClientRect()
    const sums=rect('[data-summary]'), cancel=rect('.t-dialog__cancel'), area=rect('.alloc-note textarea')
    const ctx=document.createElement('canvas').getContext('2d')
    const quantities=[...d.querySelectorAll('.alloc-amount input')]
    return quantities.every(input=>{
      ctx.font=getComputedStyle(input).font
      return input.clientWidth>=Math.ceil(ctx.measureText(input.placeholder).width)
    }) && (sums.right<cancel.left || sums.bottom<cancel.top) && area.bottom<sums.top && area.bottom<cancel.top
  })
  assert.ok(controls,'调拨提示应显示完整，备注、汇总与操作按钮不重叠')
  console.log('选定稿入口',id,'垂直滚动',overflow[1])
  for(const [width,height] of [[1123,946],[1024,860],[1280,780],[1745,860]]) {
    await page.setViewportSize({width,height})
    await ready()
    const box=await move.boundingBox()
    await checkColumns(move)
    assert.ok(box.x>=0&&box.x+box.width<=width+1&&box.y+box.height<=height+1)
    assert.ok(box.width<=width-96+1,'按内容和可用宽度限制桌面弹窗 '+box.width)
    if(width===1024) {
      for(const mode of ['stack','table','pair']) {
        await switchLayout(move,mode)
        await checkColumns(move)
        assert.ok(await move.locator('.alloc-scroll').evaluate(e=>e.scrollWidth<=e.clientWidth+1),'窄屏调入明细 '+mode)
      }
    }
    if(width===1745) {
      const destinations=move.locator('.alloc-incoming')
      const panel=await destinations.boundingBox()
      console.log('1745 宽屏弹窗、调入区',box.width,panel.width)
      assert.equal(panel.width,578)
      assert.ok(await destinations.evaluate(e=>e.scrollHeight<=e.clientHeight+1))
      await shot('wide',null)
      await compareLayouts(move)
    }
    assert.ok(await move.locator('.alloc-scroll').evaluate(e=>e.scrollWidth<=e.clientWidth+1),'调入明细宽度 '+width)
  }
  await page.setViewportSize({width:1184,height:860})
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
  await move.locator('[data-plan="08"]').waitFor()
  assert.equal(await move.locator('[data-summary] strong').innerText(),'0')
  await el('select').selectOption('parts/transfer-mixed')
  await move.locator('[data-summary] strong').filter({hasText:'8'}).waitFor()
  await el('select').selectOption('finished/transfer')
  await move.locator('[data-summary] strong').filter({hasText:'0'}).waitFor()
  await move.locator('[data-add-target]').waitFor()
  assert.equal(await move.locator('[data-target]').count(),0)
  await el('select').selectOption('finished/transfer-mixed')
  const field = move.locator('[data-amount="alloc-2-2"] input')
  await field.fill('4')
  await move.locator('[data-summary] strong').filter({hasText:'12'}).waitFor()
  await switchLayout(move,'table')
  await el('button').click()
  await move.locator('[data-summary] strong').filter({hasText:'10'}).waitFor()
  assert.equal(await field.inputValue(),'2')
  await move.locator('.alloc-incoming[data-layout="table"]').waitFor()
  await page.setViewportSize({width:1745,height:860})
  await page.goto(new URL('compare.html#08-B/confirm',review).href)
  const sample=panel.locator('[data-review]')
  await sample.waitFor()
  assert.equal(await el('select').inputValue(),'confirm')
  assert.equal(await el('nav [aria-current]').getAttribute('data-layout'),'stack')
  assert.deepEqual(await sample.locator('.sums b,.sums strong').allInnerTexts(),['2','3','11'])
  assert.equal(await sample.locator('[data-check]').count(),2)
  assert.equal(await sample.locator('[data-leg]').count(),6)
  await panel.getByRole('button',{name:'取消',exact:true}).click()
  await move.locator('.alloc-incoming[data-layout="stack"]').waitFor()
  assert.equal(await move.locator('.alloc-note textarea').inputValue(),'已购买和未购买的货品分开清点')
  for(const previous of ['06','07','09','10']) {
    await page.goto(url+'?plan='+previous+'#finished/transfer-mixed')
    await ui('[data-plan="08"]').waitFor()
    await origin(factory).waitFor()
  }
}

try {
  const confirmOnly=process.argv.includes('--confirm-only')
  if (confirmOnly) {
    const previous=JSON.parse(await readFile(new URL('render.json',review),'utf8'))
    Object.assign(shots,previous.shots)
    await open()
    await go()
    await checkReviewFrame()
    await shot('review',check)
  } else await views()
  await checkOriginReview()
  await checkCompactReview()
  await checkLongReview()
  if (!confirmOnly) {
    await checkAnnotatedViews()
    await checkNewestStack()
    await checkEntry()
    await checkEdges()
    await checkTenant()
    await checkAllocation()
    await checkStockPresentation()
    await checkLocked()
  }
  assert.deepEqual(errors, [])
  await writeFile(new URL('render.json',review),JSON.stringify({
    plan:id, browser:'Chromium ' + browser.version(),locale:'zh-CN',dpr:1,zoom:'100%',shots
  },null,2) + '\n')
} finally {
  await browser.close()
}
