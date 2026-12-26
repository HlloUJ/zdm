// Render only this task's isolated file. No connection to a running application.
import { chromium } from 'playwright'
import { writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'

const dir=new URL('./review/',import.meta.url)
const url=new URL('index.html',dir).href
const browser=await chromium.launch({headless:true})
const context=await browser.newContext({viewport:{width:1745,height:860},deviceScaleFactor:1,locale:'zh-CN',reducedMotion:'reduce'})
const errors=[], shots=[], shotSizes={}
await context.route(/^https?:/,r=>{ errors.push(r.request().url().slice(0,120)); return r.abort() })
// Test the copy payloads without touching the system clipboard.
await context.addInitScript(()=>{
  Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.lastId=text}}})
})
const page=await context.newPage()
page.on('pageerror',e=>{errors.push(e.message);console.error(e.stack?.slice(0,520))})
page.on('console',m=>{if(m.type()==='error'){errors.push(m.text());console.error(m.text().slice(0,220))}})
page.setDefaultTimeout(3400)
const el=s=>page.locator(s)
const click=(s,text)=>el(s).getByText(text,{exact:true}).first().click()
const settle=async()=>{
  await page.evaluate(async()=>{await document.fonts.ready;await Promise.all(Array.from(document.images).map(i=>i.decode()))})
  await page.mouse.move(3,3)
  await page.waitForTimeout(285)
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'window overflow')
}
async function shot(name) {
  await settle()
  const viewport=page.viewportSize()
  const height=await page.evaluate(()=>document.documentElement.scrollHeight)
  shotSizes[name]=[viewport.width,height]
  await page.setViewportSize({width:viewport.width,height})
  await settle()
  assert.equal(await el('.t-message:visible,.t-dialog:visible').count(),0)
  await page.screenshot({path:fileURLToPath(new URL(name+'.png',dir)),animations:'disabled'})
  await page.setViewportSize(viewport)
  await settle()
  shots.push(name)
  console.log(name)
}
const first='C100826',dialog='.stock-dialog:visible'
const open=async (action,id=first)=>{
  await click('[data-actions="'+id+'"]',action)
  await el(dialog).waitFor()
}
const submit=async()=>{
  await click(dialog,'确认保存')
  await el(dialog).waitFor({state:'hidden'})
}
const fill=n=>el(dialog+' input[placeholder$="数量"]').fill(String(n))
const source=i=>el(dialog+' .source-choice').nth(i).click()
const choose=async (owner,warehouse)=>{
  await click('.choose-owner',owner)
  await click('.choose-site',warehouse)
}

const finished='成品现货库存管理',parts='配件库存管理'
async function selected(label){
  await el('.side-nav .t-menu__item.t-is-active').getByText(label,{exact:true}).waitFor()
  assert.equal(await el('.stock-page .t-radio-group,.stock-page .t-tabs').count(),0)
}
async function menu(label){
  await click('.side-nav',label)
  await selected(label)
}
const number=async(id,n)=>assert.equal(await el('[data-total="'+id+'"]').innerText(),String(n))
async function balances(id,expected) {
  const values=await Promise.all(['total','locked','available'].map(async key=>Number(await el('[data-'+key+'="'+id+'"]').innerText())))
  assert.deepEqual(values,expected)
  const available=el('[data-available="'+id+'"]')
  assert.equal(await available.evaluate(e=>e.classList.contains('t-typography--warning')),expected[2]===0)
}
const query=el('.zdm-standard-query')
const product=el('input[placeholder="请输入商品名称/商品ID/规格ID"]')
const apply=()=>click('.zdm-standard-query','查询')
const resetQuery=()=>click('.zdm-standard-query','重置')
const toPage=n=>click('.t-pagination__pager',String(n))
const rowCount=async n=>assert.equal(await el('[data-total]').count(),n)
const search=async(text='')=>{
  await product.fill(text)
  await apply()
}
const resizePage=async n=>{
  await el('.t-pagination__select').click()
  await page.locator('.t-select__list:visible').getByText(new RegExp('^'+n+'\\s*条')).first().click()
}

const ready=async()=>{
  await page.goto(url)
  await el('[data-total="'+first+'"]').waitFor()
  await settle()
}
async function layout(label){
  await selected(label)
  const n=10
  const stats=await page.evaluate(()=>{
    const body=document.querySelector('.stock-page')
    const head=[...body.querySelector('.t-table__content thead tr').querySelectorAll('th')]
    const tr=[...body.querySelectorAll('tbody tr')].filter(row=>row.querySelector('[data-actions]'))
    const left=node=>{const r=document.createRange();r.selectNodeContents(node);return r.getBoundingClientRect().left}
    const header=head.map(node=>left(node))
    const rows=tr.map(row=>{
      const cells=Array.from(row.querySelectorAll('td'))
      return [cells[0].querySelector('img').getBoundingClientRect().left, left(cells[1].firstElementChild),
        left(cells[2].querySelector('[data-total]')), left(cells[3].querySelector('[data-locked]')),
        left(cells[4].querySelector('[data-available]')), left(cells[5].querySelector('a'))]
    })
    const area=body.querySelector('.t-table__content')
    const frame=body.querySelector('.zdm-official-list-page')
    return {header,rows,over:area.scrollWidth-area.clientWidth,
      outerPadding:getComputedStyle(frame).padding,
      gaps:tr.map(row=>getComputedStyle(row.querySelector('[data-actions]')).columnGap),
      tableScroll:area.scrollHeight-area.clientHeight,
      pagerGap:body.querySelector('.t-pagination').getBoundingClientRect().top-area.getBoundingClientRect().bottom,
      weights:[...body.querySelectorAll('[data-total],[data-locked],[data-available]')].map(span=>getComputedStyle(span).fontWeight)}
  })
  const pageRect=await el('.t-pagination:visible').boundingBox()
  const box=await page.evaluate(()=>{
    const area=document.querySelector('.t-table__content'),row=area.querySelector('tbody tr')
    const heights=[...area.querySelectorAll('tbody tr')].filter(tr=>tr.querySelector('[data-actions]')).map(tr=>tr.offsetHeight)
    return {area:area.clientHeight,heights,head:area.querySelector('thead').offsetHeight,
      idHeight:row.querySelector('[data-product-id]').offsetHeight,specHeight:row.querySelector('[data-spec-id]').offsetHeight,
      hidden:[...area.querySelectorAll('tbody td,[data-product-id],[data-spec-id]')].some(el=>el.scrollWidth>el.clientWidth+1)}
  })
  console.log(label,page.viewportSize().width,JSON.stringify(box),'pager',pageRect?.y)
  assert.equal(box.hidden,false)
  assert.equal(box.heights.length,n)
  assert.ok(box.heights.every(h=>h>0))
  if (page.viewportSize().width>=1280) assert.equal(new Set(box.heights).size,1)
  assert.equal(box.idHeight,box.specHeight)
  assert.equal(stats.outerPadding,'32px')
  assert.ok(stats.gaps.every(gap=>gap==='16px'))
  assert.equal(stats.tableScroll,0)
  assert.equal(box.area,box.head+box.heights.reduce((sum,h)=>sum+h,0))
  assert.ok(stats.pagerGap>=0 && stats.pagerGap<=16,'Native pager follows the last row')
  await el('.t-pagination:visible').scrollIntoViewIfNeeded()
  const pagerInView=await el('.t-pagination:visible').boundingBox()
  assert.ok(pagerInView.y>=64 && pagerInView.y+pagerInView.height<=page.viewportSize().height)
  await page.evaluate(()=>window.scrollTo(0,0))
  const controls=await query.evaluate(form=>{
    const fields=[...form.querySelectorAll('input')].map(i=>i.getBoundingClientRect())
    const buttons=form.querySelector('.filter-actions').getBoundingClientRect()
    return {right:fields[0].right,bottom:fields[0].bottom,buttonX:buttons.x,buttonY:buttons.y}
  })
  assert.ok(controls.right<=controls.buttonX || controls.bottom<=controls.buttonY)
  assert.ok(pageRect && pageRect.x >= 0 && pageRect.x+pageRect.width <= page.viewportSize().width)
  assert.equal(await query.locator('input').count(),1)
  assert.equal(await el('[data-product-id]').count(),n)
  assert.equal(await el('[data-spec-id]').count(),n)
  const ids=await el('[data-spec-id]').evaluateAll(nodes=>nodes.map(node=>node.dataset.specId))
  assert.equal(new Set(ids).size,n)
  assert.ok(ids.every(id=>id.length===12 && id.at(-4)===(label===finished?'4':'5')))
  assert.ok((await el('[data-product-id]').evaluateAll(nodes=>nodes.map(node=>node.dataset.productId)))
    .every(id=>id.length===12 && id.at(-4)===(label===finished?'1':'2')))
  assert.equal(await el('[data-product-id] .copy-icon-button,[data-spec-id] .copy-icon-button').count(),n*2)
  assert.equal(await el('.t-pagination__total').innerText().then(t=>t.includes('12')),true)
  assert.deepEqual(await el('.stock-page .t-table__content thead th').allInnerTexts(),['商品信息','销售规格','总库存','锁定库存','可售库存','操作'])
  assert.equal(stats.over,0)
  assert.equal(stats.rows.length,n)
  for(const row of stats.rows) row.forEach((v,i)=>assert.ok(Math.abs(v-stats.header[i])<=2,'Column '+i+' misaligned'))
  assert.ok(stats.weights.every(w=>Number(w)===400))
  assert.equal(stats.weights.length,n*3)
  const stockRows=await el('[data-actions]').evaluateAll(nodes=>nodes.map(cell=>({
    values:[...cell.closest('tr').querySelectorAll('[data-total],[data-locked],[data-available]')].map(span=>span.innerText),
    colors:[...cell.closest('tr').querySelectorAll('[data-total],[data-locked],[data-available]')].map(span=>getComputedStyle(span).color),
    warning:cell.closest('tr').querySelector('[data-available]').classList.contains('t-typography--warning'),
    disabled:[...cell.querySelectorAll('a')].find(link=>link.textContent.trim()==='出库').classList.contains('t-is-disabled')
  })))
  for(const {values,disabled,colors,warning} of stockRows) {
    assert.ok(values.every(n=>/^\d+$/.test(n)))
    const [total,locked,available]=values.map(Number)
    assert.equal(total,locked+available)
    assert.equal(disabled,available===0)
    assert.equal(warning,available===0)
    assert.equal(colors[0],colors[1])
    assert.equal(colors[2]!==colors[0],available===0)
  }
  assert.equal(await el('.stock-page tbody [aria-expanded],.stock-page [data-stock],.stock-page .stock-breakdown').count(),0)
  assert.equal(await el('.stock-page').getByText('变更货主',{exact:true}).count(),0)
  assert.equal(await el('[data-actions] .t-is-disabled').filter({hasText:'详情'}).count(),0)
  assert.equal(await el('[data-actions] a[data-detail][href]').filter({hasText:'详情'}).count(),n)
  assert.ok((await el('[data-total]').evaluateAll(els=>els.map(e=>e.dataset.total))).every(id=>id[0]===(label===finished?'C':'P')))
}
const stockView=(kind,spec,view,section)=>url+'#'+[kind,spec,view,section].join('/')
const firstId='299661244026', partId='299663455306'
const details=el('.detail-record')
const panel=details.locator('.detail-panel')
const areas=['locations','orders','history']
const defaultShots=['','locations','history','locations','orders','history']
const copied=()=>page.evaluate(()=>window.lastId)
const dataRows=selector=>panel.locator(selector).allInnerTexts()
const panelPage=n=>click('.detail-panel .t-pagination__pager',String(n))
const action=label=>click('.detail-panel .zdm-standard-query',label)
async function showDetail(kind,id,mode,section='locations') {
  await page.goto(stockView(kind,id,mode,section))
  await el('[data-design="'+mode+'"][data-spec="'+id+'"] [data-current="'+section+'"]').waitFor()
  await settle()
}
async function switchTo(section) {
  await details.locator('[data-section="'+section+'"]').click()
  await el('[data-current="'+section+'"]').waitFor()
  await page.waitForFunction(section=>document.querySelector('.detail-panel')?.dataset.current===section,section)
}
async function detailShot(name) {
  await settle()
  const viewport=page.viewportSize()
  const height=await page.evaluate(()=>document.querySelector('.t-drawer')?innerHeight:document.documentElement.scrollHeight)
  await page.setViewportSize({width:viewport.width,height})
  await page.waitForFunction(()=>!document.querySelector('.t-message,.t-dialog'))
  await page.evaluate(()=>window.scrollTo(0,0))
  await page.screenshot({path:fileURLToPath(new URL(name+'.png',dir)),animations:'disabled'})
  shotSizes[name]=[viewport.width,height]
  shots.push(name)
  await page.setViewportSize(viewport)
}
const assertSums=async totals=>{
  assert.deepEqual((await details.locator('[data-balance]').allInnerTexts()).map(Number),totals)
  assert.equal(totals[0],totals[1]+totals[2])
}
async function checkOrders(expected){
  const qty=await dataRows('[data-order-qty]')
  assert.equal(qty.reduce((n,q)=>n+Number(q),0),expected)
  const orders=await panel.locator('[data-order]').evaluateAll(els=>els.map(e=>e.dataset.order))
  assert.equal(new Set(orders).size,qty.length)
  assert.equal((await dataRows('[data-responsible]')).length,qty.length)
  assert.equal((await dataRows('[data-phone]')).length,qty.length)
  for (const number of orders) assert.match(number,/^XS\d{13}$/)
}
async function checkView(mode,section) {
  const stats=await details.evaluate(d=>{
    const table=d.querySelector('.t-table__content')
    const panel=d.querySelector('.detail-panel')
    const fields=[...d.querySelectorAll('.t-form__item .t-input')]
    const actions=d.querySelector('.filter-actions button').getBoundingClientRect()
    const overlap=fields.some(e=>{
      const r=e.getBoundingClientRect()
      return r.right>actions.left && r.bottom>actions.top && r.top<actions.bottom
    })
    const visible=e=>{
      const r=e.getBoundingClientRect()
      return r.left>=0 && r.right<=innerWidth+1 && r.top>=0 && r.bottom<=innerHeight+1 && r.width>0
    }
    return {
      nav:[...d.querySelectorAll('[data-section]')].filter(visible).length,
      fields:[...d.querySelectorAll('[data-balance]')].filter(visible).length,
      product:d.querySelector('.detail-ids')?.innerText,
      overflow:Math.max(0,table.scrollWidth-table.clientWidth,panel.scrollWidth-panel.clientWidth,
        document.documentElement.scrollWidth-innerWidth),overlap,
      clip:[...d.querySelectorAll('.detail-panel td, .detail-panel .detail-number, .contact-number')].some(e=>e.scrollWidth>e.clientWidth+1),
    }
  })
  const context=JSON.stringify([page.viewportSize().width,mode,section,stats])
  assert.ok(stats.nav===3 && stats.fields===3 && stats.product.includes(firstId) &&
    stats.product.includes('299661241826'),context)
  assert.ok(!stats.overlap && !stats.overflow && !stats.clip,context)
  assert.equal(await details.locator('.detail-panel table tbody').count(),1)
  await assertSums([35,5,30])
  if(section==='locations'){
    assert.deepEqual(await dataRows('[data-position-total]'),['10','5','20'])
    assert.deepEqual(await dataRows('[data-position-locked]'),['2','1','2'])
    assert.deepEqual(await dataRows('[data-position-sale]'),['8','4','18'])
  } else if (section==='orders') await checkOrders(5)
  else {
    assert.deepEqual(await dataRows('[data-type]'),['货主变更','出库','货主变更','入库','出库'])
    const transfer=panel.locator('tbody tr').first()
    assert.deepEqual(await transfer.locator('[data-delta]').allInnerTexts(),['-2','+2'])
    assert.deepEqual(await transfer.locator('[data-owner-flow]').evaluateAll(es=>es.map(e=>e.textContent.replace(/\s/g,''))),['2220','35'])
    assert.match(await transfer.locator('[data-site-flow]').innerText(),/25\s*不变/)
    assert.ok((await transfer.innerText()).includes('福建石材厂')&&(await transfer.innerText()).includes('装点猫'))
  }
}
async function changeView(n) {
  await el('[data-design-switch]').click()
  await el('.t-select__list:visible').getByText(new RegExp('^0'+n)).click()
  await el('[data-design="'+n+'"]').waitFor()
  await settle()
}

async function renderModes(width,height,capture) {
  await page.setViewportSize({width,height})
  for (let mode=1;mode<=5;mode++){
    await showDetail('finished',firstId,mode)
    for(const section of areas){
      if(section!=='locations') await switchTo(section)
      await page.waitForFunction(()=>document.querySelector('.detail-panel tbody tr'))
      await page.waitForTimeout(95)
      await checkView(mode,section)
      if(capture)await detailShot('detail-0'+mode+(section===defaultShots[mode]?'':'-'+section))
      if(width===960 && mode===1 && section==='orders')await detailShot('detail-narrow')
    }
    if(capture)console.log('OK: layout '+mode+' all three panels')
  }
  console.log('OK: desktop layout and data',width)
}
async function reviewDetails(){
  await ready()
  await renderModes(1745,860,true)
  await showDetail('parts',partId,1,'orders')
  await assertSums([80,12,68])
  await detailShot('detail-parts')
  const allOrders=[]
  for(const pageNumber of [1,2,3]){
    if(pageNumber>1) await panelPage(pageNumber)
    await checkOrders(pageNumber===3?2:5)
    allOrders.push(...await dataRows('[data-order]'))
  }
  assert.equal(new Set(allOrders).size,12)
  await panelPage(2)
  const pageTwo=await dataRows('[data-order]')
  await switchTo('history')
  await panel.locator('.t-date-range-picker').click()
  await page.getByText('近7天',{exact:true}).click()
  await action('查询')
  await panel.getByText(/共\s*6\s*条数据/).waitFor()
  await panelPage(2)
  assert.equal((await dataRows('[data-change]')).length,1)
  await switchTo('orders')
  assert.deepEqual(await dataRows('[data-order]'),pageTwo)
  const orderInput=panel.locator('input[placeholder="请输入订单号/负责人"]')
  await orderInput.fill(pageTwo[0].trim())
  await orderInput.press('Enter')
  await panel.getByText(/共\s*1\s*条数据/).waitFor()
  await switchTo('history')
  assert.equal((await dataRows('[data-change]')).length,1)
  await panel.locator('input[placeholder="请选择变动类型"]').click()
  await el('.t-select__list:visible').getByText('货主变更',{exact:true}).click()
  await action('查询')
  await panel.getByText(/共\s*1\s*条数据/).waitFor()
  assert.deepEqual(await dataRows('[data-type]'),['货主变更'])
  await action('重置')
  await panel.getByText(/共\s*27\s*条数据/).waitFor()
  await panel.locator('.t-pagination__select').click()
  await el('.t-select__list:visible').getByText(/^20\s*条/).click()
  await page.waitForFunction(()=>document.querySelectorAll('[data-change]').length===20)
  await panel.locator('[data-change]').last().scrollIntoViewIfNeeded()
  assert.ok(await page.evaluate(()=>scrollY>0))
  const bottomNav=await details.locator('[data-section="orders"]').boundingBox()
  assert.ok(bottomNav.y>=64 && bottomNav.y<300)
  await switchTo('orders')
  assert.equal(await orderInput.inputValue(),pageTwo[0].trim())
  await checkOrders(1)
  await action('重置')
  await panel.getByText(/共\s*12\s*条数据/).waitFor()
  console.log('OK: independent pages, queries, period, type, sticky switch from 20 rows')
  await showDetail('finished',firstId,1)
  const siteButton=details.getByRole('button',{name:'查看福建石材厂仓库地址'})
  await siteButton.click()
  const address=el('[data-address]:visible')
  await address.getByText(/南安市/).waitFor()
  await detailShot('detail-address')
  await address.getByText('复制地址').click()
  assert.equal(await copied(),'福建省泉州市南安市水头镇海禾石材园 6 号库')
  await details.locator('.detail-title').click()
  await address.waitFor({state:'hidden'})
  await details.locator('[data-filter="2"]').click()
  await details.locator('[data-current="orders"]').waitFor()
  await assertSums([35,5,30])
  await checkOrders(1)
  assert.equal(await panel.locator('[data-responsible]').innerText(),'林晓岚')
  await panel.getByRole('button',{name:'复制林晓岚的电话'}).click()
  assert.equal(await copied(),'10000007653')
  await details.getByRole('button',{name:/复制订单号/}).click()
  const one=await copied()
  assert.equal(one,await panel.locator('[data-order]').getAttribute('data-order'))
  await action('重置')
  await panel.getByText(/共\s*3\s*条数据/).waitFor()
  await checkOrders(5)
  await switchTo('locations')
  await panel.locator('[data-ledger="2"]').click()
  await details.locator('[data-current="history"]').waitFor()
  assert.ok((await panel.locator('tbody tr').first().innerText()).includes('货主变更'))
  assert.equal(await panel.locator('input[placeholder="请选择货主"]').inputValue(),'装点猫')
  assert.equal(await panel.locator('input[placeholder="请选择仓库"]').inputValue(),'福建石材厂仓库')
  await action('重置')
  await panel.getByText(/共\s*29\s*条数据/).waitFor()
  await changeView(3)
  await el('[data-warehouse="福建石材厂仓库"]').click()
  await panel.getByText(/共\s*18\s*条数据/).waitFor()
  await switchTo('locations')
  assert.deepEqual(await dataRows('[data-position-total]'),['5','20'])
  await detailShot('detail-warehouse')
  await switchTo('orders')
  await checkOrders(3)
  await el('[data-warehouse="全部仓库"]').click()
  await changeView(4)
  await checkOrders(5)
  await details.getByRole('button',{name:'复制陈雨晴的核对信息'}).click()
  const msg=await copied()
  assert.ok(msg.includes('岩板圆餐桌')&&msg.includes(firstId)&&msg.includes('装点猫中心仓')&&msg.includes('福建石材厂仓库'))
  assert.equal(msg.match(/XS\d{13}/g).length,2)
  assert.ok(!msg.includes(one))
  await details.locator('[data-person-link="陈雨晴"]').click()
  await panel.getByText(/共\s*2\s*条数据/).waitFor()
  await checkOrders(4)
  await changeView(5)
  await checkOrders(4)
  await switchTo('locations')
  await details.getByRole('button',{name:'查看装点猫中心仓地址'}).click()
  await address.getByText(/晋江市/).waitFor()
  await details.locator('.detail-title').click()
  await changeView(1)
  await switchTo('orders')
  await checkOrders(4)
  console.log('OK: warehouse scopes, both sides of owner change, staff, drawer, copy, selector')

  await showDetail('finished','299655204765',1,'orders')
  await assertSums([8,8,0])
  await checkOrders(8)
  assert.ok(await details.locator('[data-balance="available"]').evaluate(e=>e.classList.contains('detail-zero')))
  await showDetail('parts','299657865353',1,'orders')
  await assertSums([14,0,14])
  await details.getByText(/暂无锁定订单/).waitFor()
  await showDetail('parts','299660235181',1,'orders')
  await assertSums([3,1,2])
  assert.equal(await details.locator('[data-phone]').innerText(),'暂未登记')
  await showDetail('parts','299660235178',1)
  await assertSums([0,0,0])
  await details.getByText(/暂无库存$/).waitFor()
  await switchTo('history')
  await details.getByText(/暂无库存变动记录/).waitFor()
  await showDetail('parts',partId,2)
  await assertSums([80,12,68])
  assert.equal(await panel.locator('[data-position]').count(),2)
  await showDetail('parts','299657865352',2,'orders')
  await assertSums([24,4,20])
  await checkOrders(4)
  await showDetail('parts','299657865353',2)
  await assertSums([14,0,14])
  assert.deepEqual(await dataRows('[data-position]'),['装点猫','泉州五金厂'])
  await ready()
  await open('出库')
  await source(1)
  await fill(2)
  await submit()
  await el('[data-detail="'+firstId+'"]').click()
  await details.waitFor()
  await assertSums([33,5,28])
  await switchTo('history')
  assert.equal((await dataRows('[data-type]'))[0],'出库')
  assert.equal((await dataRows('[data-delta]'))[0],'-2')
  await click('.detail-page-nav','返回列表')
  await balances(first,[33,5,28])
  await toPage(2)
  await el('[data-detail="299652854489"]').click()
  await details.waitFor()
  await assertSums([12,3,9])
  await changeView(2)
  await click('.detail-page-nav','返回列表')
  await el('[data-detail="299652854489"]').waitFor()
  await rowCount(2)
  await menu(parts)
  await search('299660235178')
  await rowCount(1)
  await open('入库','P200378')
  await choose('装点猫','泉州五金厂仓库')
  await fill(7)
  await submit()
  await el('[data-detail="299660235178"]').click()
  await details.waitFor()
  await assertSums([7,0,7])
  assert.ok((await details.innerText()).includes('泉州五金厂仓库'))
  await switchTo('history')
  assert.deepEqual(await dataRows('[data-type]'),['入库'])
  assert.deepEqual(await dataRows('[data-delta]'),['+7'])
  await changeView(5)
  await page.keyboard.press('Escape')
  await details.waitFor({state:'hidden'})
  await rowCount(1)
  assert.equal(await product.inputValue(),'299660235178')
  console.log('OK: held, empty, missing phone, list state, receipt and issue in history')
  await page.reload()
  for (const width of [1366,1280,960]) await renderModes(width,800,false)
  await showDetail('finished',firstId,1,'history')
  const controls=await panel.locator('.t-pagination').evaluate(e=>[...e.children].map(c=>{
    const box=c.getBoundingClientRect()
    return [box.left,box.right,box.top+box.height/2]
  }))
  assert.equal(controls.length,5)
  assert.ok(controls.every(c=>Math.abs(c[2]-controls[0][2])<=1))
  assert.ok(controls[3][0]-controls[2][1]<=16 && controls[4][0]-controls[3][1]<=16)
  await panelPage(2)
  assert.equal(await panel.locator('[data-change]').first().getAttribute('data-change'),'5')
  await switchTo('orders')
  await switchTo('history')
  assert.equal(await panel.locator('[data-change]').first().getAttribute('data-change'),'5')
  await panel.locator('.t-pagination__select').click()
  await el('.t-select__list:visible').getByText(/^10\s*条/).click()
  await page.waitForFunction(()=>document.querySelectorAll('[data-change]').length===10)
  assert.equal(await panel.locator('[data-change]').first().getAttribute('data-change'),'0')
  assert.deepEqual(errors,[])
  console.log('OK: inventory detail scenarios')
  await page.setViewportSize({width:1745,height:860})
  await page.goto(new URL('details.html',dir).href)
  await settle()
  assert.equal(await el('.thumb img').count(),15)
  assert.ok(await el('.thumb img').evaluateAll(images=>images.every(img=>img.complete && img.naturalWidth>0)))
  const destinations=await el('figcaption a').evaluateAll(anchors=>anchors.map(a=>a.href))
  assert.deepEqual(destinations,[1,2,3,4,5].flatMap(n=>areas.map(section=>stockView('finished',firstId,n,section))))
  await el('.thumb').nth(4).click()
  await el('dialog[open]').waitFor()
  await page.keyboard.press('ArrowRight')
  assert.equal(await el('#zoom-title').innerText(),'02 左侧摘要 · 库存变动记录')
  await el('#try').click()
  await el('[data-design="2"] [data-current="history"]').waitFor()
  await assertSums([35,5,30])
  assert.deepEqual(errors,[])
  console.log('OK: 15 matching screenshots and direct detail links')
}
const sizes=[[1600,1000],[1366,768],[1280,720],[1120,800],[960,800]]
async function reviewLists(){
  await ready()
  await shot('list-finished')
  await balances(first,[35,5,30])
  await balances('C100865',[8,8,0])
  await layout(finished)
  await menu(parts)
  await shot('list-parts')
  await balances('P200406',[80,12,68])
  await balances('P200379',[6,6,0])
  await layout(parts)
  await menu(finished)
  const held='C100865'
  await open('入库',held)
  await choose('装点猫','装点猫中心仓')
  await fill(3)
  await submit()
  await balances(held,[11,8,3])
  await open('出库',held)
  await fill(3)
  await submit()
  await balances(held,[8,8,0])
  await menu(parts)
  for(const [type,id] of [['商品','299663452406'],['规格','299663455306']]){
    await el('button[aria-label="复制'+type+' ID '+id+'"]').first().click()
    assert.equal(await page.evaluate(()=>window.lastId),id)
  }
  await el('[data-total]').last().scrollIntoViewIfNeeded()
  await page.waitForFunction(()=>[...document.querySelectorAll('.stock-page thead')].some(e=>
    Math.abs(e.getBoundingClientRect().top-document.querySelector('.top-nav').getBoundingClientRect().bottom)<=1))
  assert.ok(await page.evaluate(()=>scrollY>0 && document.querySelector('.t-table__content').scrollTop===0))
  await toPage(2)
  await rowCount(2)
  await number('P200381',3)
  await menu(finished)
  await rowCount(10)
  await toPage(2)
  await rowCount(2)
  await number('C100889',12)
  await menu(parts)
  await rowCount(2)
  await menu(finished)
  await search('299661241826')
  await rowCount(2)
  await number(first,35)
  await number('C100827',20)
  await product.fill('299661244027')
  await product.press('Enter')
  await rowCount(1)
  await number('C100827',20)
  await resetQuery()
  await rowCount(10)
  await resizePage(20)
  await rowCount(12)
  await menu(parts)
  await rowCount(2)
  await resizePage(50)
  await rowCount(12)
  await menu(finished)
  await rowCount(12)
  await resizePage(10)
  await menu(parts)
  await resizePage(10)
  await click('.side-nav','库存管理')
  await el('[data-menu-path="#parts"]').waitFor({state:'hidden'})
  await click('.side-nav','库存管理')
  await selected(parts)
  const leg='P200378'
  await product.fill('梯形钢制桌腿')
  await rowCount(10)
  await apply()
  await rowCount(4)
  await product.fill('299660235178')
  await rowCount(4)
  await apply()
  await rowCount(1)
  await number(leg,0)
  assert.equal(await el('[data-total]').count(),1)
  await open('入库',leg)
  await choose('装点猫','泉州五金厂仓库')
  await fill(5)
  await submit()
  await balances(leg,[5,0,5])
  await menu(finished)
  await number(first,35)
  assert.equal(await product.inputValue(),'')
  await search('圆餐桌')
  assert.equal(await el('[data-total]').count(),2)
  await open('出库')
  await source(1)
  await fill(5)
  await el(dialog).getByText(/已锁定 1 张，本次最多可出库 4 张，请减少数量/).waitFor()
  assert.ok(await el(dialog).getByRole('button',{name:'确认保存'}).isDisabled())
  await fill(2)
  await submit()
  await balances(first,[33,5,28])
  await page.goBack()
  await selected(parts)
  assert.equal(await product.inputValue(),'299660235178')
  await balances(leg,[5,0,5])
  await page.goForward()
  await selected(finished)
  await balances(first,[33,5,28])
  assert.equal(await product.inputValue(),'圆餐桌')
  await search('配件')
  await click('.stock-page','清空查询条件')
  await layout(finished)
  await menu(parts)
  await balances(leg,[5,0,5])
  await resetQuery()
  await balances(leg,[5,0,5])
  await search('299663452406')
  await rowCount(4)
  await search('299663455307')
  await rowCount(1)
  await search('炭黑')
  await rowCount(0)
  await resetQuery()
  await click('.sample-tools','重置体验')
  await click('.t-dialog:visible','确认重置')
  await balances(leg,[0,0,0])
  await layout(parts)
  await menu(finished)
  await balances(first,[35,5,30])
  await page.goto(url+'#parts')
  await page.reload()
  await selected(parts)
  for(const [width,height] of sizes) {
    await page.setViewportSize({width,height})
    await ready()
    if(width===960)await shot('list-narrow')
    await layout(finished)
    await menu(parts)
    await settle()
    await layout(parts)
    await open('入库',leg)
    await click(dialog,'取消')
    await number(leg,0)
  }
  await page.goto(new URL('gallery.html',dir).href)
  await el('.entry').click()
  await el('[data-stock="'+first+'"]').waitFor()
  assert.ok(page.url().endsWith('flows.html'))
  assert.deepEqual(errors,[])
  console.log('OK: native list, page scroll, fixed header, warning on zero only, unified search, total, held, available, issue limits, product and spec IDs, pagination and page sizes, headings, all rows, numeric values, two menus, history navigation, separate searches, inbound, outbound, preservation, zero, reset and former preview')
}

try {
  const detailsOnly=process.argv.includes('--details')
  if(!detailsOnly) await reviewLists()
  await reviewDetails()
  if(!detailsOnly) {
    const report={browser:browser.version(),viewport:[1745,860],otherViewports:sizes,
      detailViewports:[[1745,860],[1366,800],[1280,800],[960,800]],dpr:1,shotSizes,locale:'zh-CN',shots}
    await writeFile(new URL('list-render.json',dir),JSON.stringify(report,null,2)+'\n')
  }
} finally {await browser.close()}
