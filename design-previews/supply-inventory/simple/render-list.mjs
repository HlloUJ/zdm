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
const stockView=(kind,spec,view)=>url+'#'+kind+'/'+spec+'/'+view
const firstId='299661244026', partId='299663455306'
const details=el('.detail-record')
async function showDetail(kind,id,mode) {
  await page.goto(stockView(kind,id,mode))
  await el('[data-design="'+mode+'"][data-spec="'+id+'"]').waitFor()
  await settle()
}
async function detailShot(name) {
  await settle()
  const viewport=page.viewportSize()
  const height=await page.evaluate(()=>document.querySelector('.t-drawer')?innerHeight:document.documentElement.scrollHeight)
  await page.setViewportSize({width:viewport.width,height})
  await settle()
  await page.waitForFunction(()=>!document.querySelector('.t-message,.t-dialog'))
  await page.evaluate(()=>window.scrollTo(0,0))
  await page.screenshot({path:fileURLToPath(new URL(name+'.png',dir)),animations:'disabled'})
  shotSizes[name]=[viewport.width,height]
  shots.push(name)
  console.log(name,height,await details.locator('[data-order]').count())
  await page.setViewportSize(viewport)
  await settle()
}

const assertSums=async (totals,expected=totals[1])=>{
  const summary=await details.locator('[data-balance]').allInnerTexts()
  assert.deepEqual(summary.map(Number),totals)
  const quantities=await details.locator('[data-order-qty]').allInnerTexts()
  assert.equal(quantities.reduce((n,q)=>n+Number(q),0),expected)
  const orders=await details.locator('[data-order]').evaluateAll(els=>els.map(e=>e.dataset.order))
  assert.equal(new Set(orders).size,quantities.length)
  for (const number of orders) assert.match(number,/^XS\d{13}$/)
}
async function checkView() {
  const stats=await details.evaluate(d=>{
    const pane=d.closest('.stock-detail-page,.t-drawer__body')
    const area=pane.getBoundingClientRect()
    const panel=d.querySelector('.detail-site-panel')
    return {
      overflow:d.scrollWidth-d.clientWidth,
      tableOver:[...d.querySelectorAll('.t-table__content')].map(t=>t.scrollWidth-t.clientWidth),
      panel:panel ? panel.scrollHeight-panel.clientHeight : 0,
      clip:[...d.querySelectorAll('td,.detail-site-name,.detail-number,.contact-number')].some(e=>e.clientWidth && e.scrollWidth>e.clientWidth+1),
      within:area.x>=-1 && area.right<=window.innerWidth+1,
    }
  })
  const mode=await details.getAttribute('data-design')
  console.log('view',page.viewportSize().width,mode,JSON.stringify(stats))
  assert.ok(stats.within)
  assert.equal(stats.overflow,0)
  assert.equal(stats.panel,0)
  assert.equal(stats.clip,false)
  assert.ok(await details.locator('[data-responsible]').count()>0)
  assert.ok(await details.locator('[data-phone]').count()>0)
  assert.ok(stats.tableOver.every(n=>n===0))
}
async function changeView(n) {
  await el('[data-design-switch]').click()
  await el('.t-select__list:visible').getByText(new RegExp('^0'+n)).click()
  await el('[data-design="'+n+'"]').waitFor()
  await settle()
}
async function reviewDetails(){
  await page.setViewportSize({width:1745,height:860})
  for (let mode=1;mode<=5;mode++){
    await showDetail('finished',firstId,mode)
    await detailShot('detail-0'+mode)
    await checkView()
    await assertSums([35,5,30],mode===3?2:5)
  }
  await showDetail('parts',partId,1)
  await detailShot('detail-parts')
  await assertSums([80,12,68])
  await showDetail('finished',firstId,1)
  const siteButton=details.getByRole('button',{name:'查看福建石材厂仓库地址'})
  await siteButton.click()
  const address=el('[data-address]:visible')
  await address.getByText(/南安市/).waitFor()
  await settle()
  await page.screenshot({path:fileURLToPath(new URL('detail-address.png',dir)),animations:'disabled'})
  shots.push('detail-address')
  shotSizes['detail-address']=[1745,860]
  await address.getByText('复制地址').click()
  const copied=()=>page.evaluate(()=>window.lastId)
  assert.equal(await copied(),'福建省泉州市南安市水头镇海禾石材园 6 号库')
  await details.locator('.detail-title').click()
  await address.waitFor({state:'hidden'})
  await details.locator('[data-filter="2"]').click()
  await assertSums([35,5,30],1)
  assert.match(await details.locator('[data-scope]').innerText(),/福建石材厂仓库 · 装点猫/)
  assert.equal(await details.locator('[data-responsible]').innerText(),'林晓岚')
  await details.getByRole('button',{name:'复制林晓岚的电话'}).click()
  assert.equal(await copied(),'10000007653')
  await details.getByRole('button',{name:/复制订单号/}).click()
  const one=await copied()
  assert.equal(one,await details.locator('[data-order]').getAttribute('data-order'))
  await details.getByText('全部订单',{exact:true}).click()
  await assertSums([35,5,30])
  await changeView(3)
  await details.getByText('福建石材厂仓库',{exact:true}).click()
  await assertSums([35,5,30],3)
  assert.equal(await details.locator('[data-location]').getAttribute('data-location'),'福建石材厂仓库')
  await changeView(4)
  await details.getByRole('button',{name:'复制陈雨晴的核对信息'}).click()
  const msg=await copied()
  assert.ok(msg.includes('岩板圆餐桌')&&msg.includes(firstId)&&msg.includes('装点猫中心仓')&&msg.includes('福建石材厂仓库'))
  assert.equal(msg.match(/XS\d{13}/g).length,2)
  assert.ok(!msg.includes(one))
  await changeView(5)
  await details.getByRole('button',{name:'查看装点猫中心仓地址'}).click()
  await address.getByText(/晋江市/).waitFor()
  await details.locator('.detail-title').click()
  await changeView(1)
  console.log('OK: warehouse scopes, staff group, drawer, copy and selector')

  await showDetail('finished','299655204765',1)
  await assertSums([8,8,0])
  assert.ok(await details.locator('[data-balance="available"]').evaluate(e=>e.classList.contains('detail-zero')))
  await showDetail('parts','299657865353',1)
  await assertSums([14,0,14])
  await details.getByText('暂无锁定订单',{exact:true}).waitFor()
  await showDetail('parts','299660235181',1)
  await assertSums([3,1,2])
  assert.equal(await details.locator('[data-phone]').innerText(),'暂未登记')
  await showDetail('parts','299660235178',1)
  await assertSums([0,0,0])
  await details.getByText(/暂无库存/).waitFor()
  await showDetail('parts',partId,2)
  await assertSums([80,12,68])
  assert.equal(await details.locator('[data-grouped="site"] [data-position]').count(),2)
  await showDetail('parts','299657865352',2)
  await assertSums([24,4,20])
  await showDetail('parts','299657865353',2)
  await assertSums([14,0,14])
  // P200453 has two owners at the same site and no holds for either owner.
  assert.equal(await details.locator('[data-location]').count(),1)
  assert.deepEqual(await details.locator('[data-grouped] [data-position]').allInnerTexts(),['装点猫','泉州五金厂'])
  assert.equal(await details.getByText('暂无锁定订单',{exact:true}).count(),2)
  await ready()
  await open('出库')
  await source(1)
  await fill(2)
  await submit()
  await el('[data-detail="'+firstId+'"]').click()
  await details.waitFor()
  await assertSums([33,5,28])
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
  await changeView(5)
  await page.keyboard.press('Escape')
  await details.waitFor({state:'hidden'})
  await rowCount(1)
  assert.equal(await product.inputValue(),'299660235178')
  await number('P200378',7)
  await page.goForward()
  await details.waitFor()
  await page.goBack()
  await details.waitFor({state:'hidden'})
  console.log('OK: held/empty/no phone, return and list state, receipt')
  // Restore the same fixture used in the wide captures after the stock-change checks.
  await page.reload()
  for(const width of [1366,1280,960]){
    await page.setViewportSize({width,height:800})
    for(let mode=1;mode<=5;mode++){
      await showDetail('finished',firstId,mode)
      await checkView()
      await assertSums([35,5,30],mode===3?2:5)
      if(mode===1&&width===960)await detailShot('detail-narrow')
    }
  }
  assert.deepEqual(errors,[])
  console.log('OK: inventory detail scenarios')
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
