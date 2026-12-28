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
const first='C100826',dialog=':is(.stock-dialog,.receipt-dialog):visible'
const openReceipt=async (id=first)=>{
  await click('[data-actions="'+id+'"]','入库')
  await el('.receipt-dialog:visible').waitFor()
}
const openDetail=async (id=first)=>{
  await click('[data-actions="'+id+'"]','详情')
  await details.locator('[data-current="locations"]').waitFor()
}
const submit=async(label='确认保存')=>{
  await click(dialog,label)
  await el(dialog).waitFor({state:'hidden'})
}
const fill=n=>el(dialog+' input[placeholder$="数量"]').fill(String(n))
const source=i=>el(dialog+' .source-choice').nth(i).click()
const beginReceipt=async state=>{
  const receipt=el('.receipt-dialog:visible')
  await receipt.waitFor()
  assert.equal(await receipt.locator('input:checked,[data-provider],#purchase-warning').count(),0)
  assert.equal(await receipt.locator('.t-form-item__quantity .t-input').innerText(),'')
  assert.equal(await receipt.locator('textarea[placeholder="请输入备注"]').count(),1)
  await receipt.locator('[data-purchase]').getByText(state,{exact:true}).click()
}
const selectUnit=async (field,tab,name)=>{
  const input=el(dialog+' [data-'+field+'] input')
  await input.click()
  const tabs=el('[data-directories]:visible').last()
  await tabs.waitFor()
  assert.deepEqual(await tabs.getByRole('tab').allTextContents(),['供应商','租户'])
  if(await tabs.getByRole('tab',{selected:true}).innerText()!==tab)
    await tabs.getByRole('tab',{name:tab,exact:true}).click()
  await click('.t-select__list:visible',name)
  await tabs.waitFor({state:'hidden'})
  assert.ok((await input.inputValue()).includes(name))
}
const chooseSite=async site=>{
  await el(dialog+' [data-site] input').click()
  await click('.t-select__list:visible',site)
}
const buyAt=async (place,site,unit)=>{
  await beginReceipt('已购买')
  await click('[data-place]',place)
  if(unit) await selectUnit('organisation','供应商',unit)
  await chooseSite(site)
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
    actions:[...cell.querySelectorAll('a,button')].map(link=>link.textContent.trim())
  })))
  for(const {values,actions,colors,warning} of stockRows) {
    assert.ok(values.every(n=>/^\d+$/.test(n)))
    const [total,locked,available]=values.map(Number)
    assert.equal(total,locked+available)
    assert.deepEqual(actions,['详情','入库'])
    assert.equal(warning,available===0)
    assert.equal(colors[0],colors[1])
    assert.equal(colors[2]!==colors[0],available===0)
  }
  assert.equal(await el('.stock-page tbody [aria-expanded],.stock-page [data-stock],.stock-page .stock-breakdown').count(),0)
  assert.equal(await el('.stock-page').getByText('变更货主',{exact:true}).count(),0)
  assert.equal(await el('[data-actions] .t-is-disabled').count(),0)
  assert.equal(await el('[data-actions] a[data-detail][href]').filter({hasText:'详情'}).count(),n)
  assert.ok((await el('[data-total]').evaluateAll(els=>els.map(e=>e.dataset.total))).every(id=>id[0]===(label===finished?'C':'P')))
}
const stockView=(kind,spec,section)=>url+'#'+[kind,spec,section].join('/')
const firstId='299661244026', partId='299663455306'
const details=el('.detail-record')
const panel=details.locator('.detail-panel')
const backToList=()=>details.getByRole('link',{name:'返回列表',exact:true}).click()
const areas=['locations','orders','history']
const detailImages={locations:'detail-01',orders:'detail-01-orders',history:'detail-01-history'}
const copied=()=>page.evaluate(()=>window.lastId)
const dataRows=selector=>panel.locator(selector).allInnerTexts()
const summaryLabels=()=>details.locator('.detail-split > span').evaluateAll(items=>items.map(node=>{
  const label=node.querySelector('[data-purchase-status]')
  const total=node.querySelector('[data-split]')
  const tag=label.getBoundingClientRect()
  const number=total.getBoundingClientRect()
  if (tag.width<=0 || number.left<tag.right || Math.abs(tag.top+tag.height/2-number.top-number.height/2)>1)
    throw Error('purchase label and total must share a line')
  return label.innerText+' '+total.innerText
}))
const panelPage=n=>click('.detail-panel .t-pagination__pager',String(n))
const action=label=>click('.detail-panel .zdm-standard-query',label)
async function showDetail(kind,id,section='locations') {
  await page.goto(stockView(kind,id,section))
  await el('[data-spec="'+id+'"] [data-current="'+section+'"]').waitFor()
  await settle()
}
async function switchTo(section) {
  await details.locator('[data-section="'+section+'"]').click()
  await el('[data-current="'+section+'"]').waitFor()
  await page.waitForFunction(section=>document.querySelector('.detail-panel')?.dataset.current===section,section)
}
async function detailShot(name,hoverTarget) {
  await settle()
  const viewport=page.viewportSize()
  const height=await page.evaluate(()=>document.documentElement.scrollHeight)
  await page.setViewportSize({width:viewport.width,height})
  await page.waitForFunction(()=>!document.querySelector('.t-message,.t-dialog'))
  await page.evaluate(()=>window.scrollTo(0,0))
  if(hoverTarget) await hoverTarget.hover()
  await page.screenshot({path:fileURLToPath(new URL(name+'.png',dir)),animations:'disabled'})
  shotSizes[name]=[viewport.width,height]
  shots.push(name)
  await page.setViewportSize(viewport)
}
const assertSums=async totals=>{
  assert.deepEqual((await details.locator('[data-balance]').allInnerTexts()).map(Number),totals)
  assert.equal(totals[0],totals[1]+totals[2])
  if (await panel.getAttribute('data-current')==='history') {
    assert.equal(await details.locator('[data-detail-actions],.detail-toolbar,.detail-sample').count(),0)
    return
  }
  for (const name of ['入库','出库','购买变更']) {
    const button=el('[data-detail-actions]').getByRole('button',{name,exact:true})
    assert.equal(await button.isDisabled(),name!=='入库' && totals[2]===0)
  }
}
async function checkOrders(expected){
  const qty=await dataRows('[data-order-qty]')
  assert.equal(qty.reduce((n,q)=>n+Number(q),0),expected)
  const orders=await panel.locator('[data-order]').evaluateAll(els=>els.map(e=>e.dataset.order))
  assert.equal(new Set(orders).size,qty.length)
  assert.equal((await dataRows('[data-responsible]')).length,qty.length)
  assert.equal((await dataRows('[data-phone]')).length,qty.length)
  assert.equal(await panel.locator('[data-phone] button,[data-phone] .copy-icon-button').count(),0)
  assert.equal(await panel.locator('[data-order] button.copy-icon-button[title="复制订单号"]').count(),qty.length)
  assert.equal(await panel.locator('[data-purchase-status] svg[aria-hidden="true"]').count(),qty.length)
  assert.equal(await panel.getByPlaceholder('请输入订单号',{exact:true}).count(),1)
  assert.equal(await panel.getByPlaceholder('请选择发货地点',{exact:true}).count(),1)
  assert.equal(await panel.locator('.t-form-item__stockType,.t-form-item__provider').count(),0)
  for (const number of orders) assert.match(number,/^XS\d{13}$/)
}
const scopeNames=['装点猫仓库','装点猫门店','供应商']
async function checkScope(name){
  assert.equal(await panel.locator('.location-choice[aria-pressed="true"]').count(),1)
  assert.equal(await panel.locator('.location-choice[aria-pressed="true"] .choice-label').innerText(),name)
  assert.equal(await panel.locator('#location-details').getAttribute('aria-label'),name+'明细')
}
async function chooseScope(name){
  await panel.locator(name==='总体汇总'?'[data-summary]':'[data-group="'+name+'"]').click()
  await checkScope(name)
}
async function filterDispatch(warehouse) {
  await switchTo('orders')
  await panel.getByPlaceholder('请选择发货地点').click()
  await click('.t-select__list:visible',warehouse)
  await action('查询')
}
async function filterMovement(type) {
  await panel.getByPlaceholder('请选择变动类型').click()
  const options=el('.t-select__list:visible .t-select-option')
  await options.first().waitFor()
  assert.deepEqual(await options.allInnerTexts(),['入库','出库','调拨','盘点','购买变更'])
  await click('.t-select__list:visible',type)
  await action('查询')
}
const siteFlows=()=>panel.locator('[data-stock-flow]').evaluateAll(nodes=>
  nodes.map(node=>[...node.querySelectorAll('span')].map(value=>Number(value.innerText))))
async function checkHistoryRows() {
  const headers=await dataRows('thead th')
  assert.deepEqual(headers.slice(-5),['装点猫购买','存放位置','变动量','变动前后','操作人'])
  assert.equal(await panel.locator('.t-table__th-site,[data-site-flow]').count(),0)
  assert.deepEqual(await siteFlows(),[[27,25],[6,8],[27,27],[30,27],[30,30],[27,30]])
  assert.deepEqual(await dataRows('[data-delta]'),['-2','+2','2','-3','3','+3'])
  assert.equal(await panel.locator('[data-purchase-delta]').count(),0)
  assert.deepEqual(await dataRows('.zdm-standard-query .filter-fields label'),['变动时间','变动类型'])
  assert.deepEqual(await dataRows('[data-type]'),['调拨','购买变更','出库','购买变更','入库'])
  assert.deepEqual(await dataRows('[data-purchase-status]'),['已购买','未购买','已购买','已购买','未购买','已购买','未购买'])
  assert.deepEqual(await dataRows('[data-change-note]'),[
    '备注：中心仓补货','备注：买入后继续寄存','备注：工厂仓库发货','备注：转为装点猫自有','备注：工厂专留给装点猫',
  ])
  assert.equal(await panel.locator('[data-order-id],[aria-label="复制订单ID"],[placeholder="请输入订单ID"]').count(),0)
  assert.doesNotMatch(await panel.innerText(),/订单\s*ID/)
  const tags=await panel.locator('.t-tag[data-type]').evaluateAll(elements=>elements.map(element=>{
    const style=getComputedStyle(element)
    return {name:element.innerText,color:style.color,background:style.backgroundColor}
  }))
  assert.deepEqual(tags.map(tag=>tag.name),await dataRows('[data-type]'))
  assert.deepEqual(tags[1],tags[3])
  assert.equal(new Set(tags.map(tag=>tag.color)).size,4)
  assert.equal(new Set(tags.map(tag=>tag.background)).size,4)
  const [changeRed,,changeBlue]=tags[1].color.match(/\d+/g).map(Number)
  const [issueRed,,issueBlue]=tags[2].color.match(/\d+/g).map(Number)
  assert.ok(changeBlue>changeRed && issueRed>issueBlue,'purchase changes use purple and issues use red')
  const times=await dataRows('[data-change-time]')
  assert.equal(times.length,5)
  times.forEach(time=>assert.match(time,/^\d\d:\d\d$/))
  assert.ok(await panel.locator('[data-change]').evaluateAll(times=>times.every(time=>{
    const row=time.closest('tr')
    const pair=row.querySelector('[data-direction]') ? [row,row.nextElementSibling] : [row]
    const note=pair.at(-1).nextElementSibling.querySelector('[data-change-note]')
    const center=e=>e.getBoundingClientRect().top+e.getBoundingClientRect().height/2
    const conversion=row.querySelector('[data-type]').innerText==='购买变更'
    const purchase=row.querySelector('[data-purchase-flow]')
    const status=[...purchase.querySelectorAll('[data-purchase-status]')]
    const stages=[...purchase.querySelectorAll('[data-purchase-stage]')]
    const labels=conversion?['变更前','变更后']:[]
    // The last line before a note has less bottom padding. Check the content area.
    const cell=purchase.closest('td')
    const style=getComputedStyle(cell)
    const middle=center(cell)+(parseFloat(style.paddingTop)-parseFloat(style.paddingBottom))/2
    return time.closest('td').rowSpan===pair.length &&
      note?.dataset.changeNote===time.dataset.change && note.closest('td').colSpan===row.cells.length &&
      Math.abs(note.getBoundingClientRect().left-time.getBoundingClientRect().left)<1 &&
      cell.rowSpan===pair.length && purchase.scrollWidth<=purchase.clientWidth+1 &&
      row.querySelector('[data-warehouse]').closest('td').cellIndex===cell.cellIndex+1 &&
      !purchase.querySelector('svg:not([data-purchase-status] svg)') &&
      status.length===(conversion?2:1) && status.every(label=>
        label.querySelector(label.innerText==='已购买'?'svg.purchased':'svg.reserved')) &&
      stages.length===labels.length && stages.every((stage,i)=>
        stage.innerText===labels[i] && stage.classList.contains('detail-secondary') &&
        stage.nextElementSibling===status[i] && Math.abs(center(stage)-center(status[i]))<1 &&
        stage.getBoundingClientRect().right<status[i].getBoundingClientRect().left) &&
      (!conversion || (status[0].getBoundingClientRect().bottom<status[1].getBoundingClientRect().top &&
        Math.abs(status[0].getBoundingClientRect().left-status[1].getBoundingClientRect().left)<1)) &&
      Math.abs(center(purchase)-middle)<2 && (pair.length===1 || !pair[1].querySelector('[data-purchase-flow]')) &&
      pair.every(tr=>{
        const balance=tr.querySelector('[data-stock-flow]')
        const delta=tr.querySelector('[data-delta]')
        const [before,after]=[...balance.querySelectorAll('span')].map(el=>Number(el.innerText))
        return tr.querySelectorAll('[data-delta]').length===1 && tr.querySelectorAll('[data-stock-flow]').length===1 &&
          balance.querySelector('svg') && balance.scrollWidth<=balance.clientWidth+1 &&
          (conversion ? before===after && /^[1-9]\d*$/.test(delta.innerText) &&
            getComputedStyle(delta).color===getComputedStyle(delta.closest('td')).color
            : after-before===Number(delta.innerText))
      })
  })),'one purchase cell per movement, with stacked before/after labels and unsigned quantity for conversions')
}
async function checkHistoryPin(capture=false) {
  const scroll=async y=>page.evaluate(async y=>{
    window.scrollTo(0,y)
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
    const box=selector=>document.querySelector(selector).getBoundingClientRect()
    const product=box('[data-overview]')
    const query=box('.movement-list .zdm-official-list-page__grid-filters')
    const head=box('.movement-list thead')
    const rows=document.querySelectorAll('.movement-list [data-change]')
    const row=i=>rows[i].closest('tr').getBoundingClientRect().top
    return {y:scrollY,join:query.top-box('.top-nav').bottom-product.height,gap:query.top-product.bottom,
      seam:head.top-query.bottom,head:head.top,first:row(0),step:row(1)-row(0),
      visible:!!document.elementFromPoint(head.left+20,head.top+head.height/2)?.closest('thead')}
  },y)
  const start=await scroll(0)
  const before=await scroll(start.join-5)
  const pinned=await scroll(start.join+start.step)
  assert.ok(start.gap>0 && Math.abs(before.gap-5)<=1 && Math.abs(pinned.gap)<=1,JSON.stringify({start,before,pinned}))
  assert.ok(Math.abs(pinned.seam)<=1 && pinned.visible && pinned.first<pinned.head,JSON.stringify(pinned))
  if (capture) {
    const name='detail-history-sticky'
    const {width,height}=page.viewportSize()
    await page.screenshot({path:fileURLToPath(new URL(name+'.png',dir)),animations:'disabled'})
    shotSizes[name]=[width,height]
    shots.push(name)
  }
  const aligned=await panel.locator('.t-table__content').evaluate(content=>{
    content.scrollLeft=content.scrollWidth
    const headers=content.querySelector('thead tr').cells
    const cells=content.querySelector('tbody tr').cells
    const matches=[...headers].every((th,i)=>
      Math.abs(th.getBoundingClientRect().left-cells[i].getBoundingClientRect().left)<=1)
    content.scrollLeft=0
    return matches
  })
  assert.ok(aligned,'pinned headers must follow the columns during horizontal scrolling')
  const end=await scroll(await page.evaluate(()=>document.documentElement.scrollHeight))
  assert.ok(end.y>pinned.y && Math.abs(end.head-pinned.head)<=1 && end.visible && end.first<pinned.first,JSON.stringify(end))
  assert.deepEqual(await scroll(0),start)
}
async function checkSiteColumns() {
  const cards=panel.locator('[data-card]')
  const labels=await cards.evaluateAll(items=>items.map(card=>
    Array.from(card.querySelectorAll('thead .detail-secondary,td.amount .detail-secondary'),n=>n.innerText)))
  for (const set of labels) assert.deepEqual(set,['总库存','锁定库存','可售库存'])
  assert.equal(await panel.locator('tbody a:not([data-inbound],[data-issue],[data-transfer],[data-stocktake],[data-convert]),tbody button,.t-table__th-address').count(),0)
  const sites=await panel.locator('[data-site]').evaluateAll(nodes=>nodes.map(node=>node.dataset.site))
  assert.deepEqual(await panel.locator('[data-site-info]').evaluateAll(nodes=>nodes.map(node=>node.dataset.siteInfo)),sites)
  assert.deepEqual(await cards.evaluateAll(nodes=>nodes.map(node=>node.dataset.card)),sites)
  assert.equal(sites.length,new Set(sites).size,'only one card per site')
  const balances=await panel.locator('[data-purchase]').evaluateAll(nodes=>nodes.map(n=>n.dataset.purchase))
  for (const selector of ['[data-inbound]','[data-issue]','[data-transfer]','[data-stocktake]','[data-convert]']) {
    assert.deepEqual(await panel.locator('tbody td:last-child '+selector+':visible').evaluateAll(nodes=>
      nodes.map(n=>n.dataset.source)),balances)
  }
  assert.deepEqual(await dataRows('[data-inbound],[data-issue],[data-transfer],[data-stocktake],[data-convert]'),balances.flatMap(()=>['入库','出库','调拨','盘点','购买变更']))
  assert.ok(await panel.locator('tbody tr').evaluateAll(rows=>rows.every(row=>{
    const status=row.querySelector('[data-purchase]')
    const actions=row.querySelectorAll('[data-inbound],[data-issue],[data-transfer],[data-stocktake],[data-convert]')
    if(!status) return !actions.length
    const sale=Number(row.querySelector('[data-part-sale],[data-site-sale]').textContent)
    return actions.length===5 && Array.from(actions).every(action=>{
      const site=action.dataset.inbound??action.dataset.issue??action.dataset.transfer??action.dataset.stocktake??action.dataset.convert
      const enabled=action.matches('[data-inbound],[data-stocktake]') || !!sale
      return action.dataset.source===status.dataset.purchase && site===status.dataset.partOf &&
        site===row.closest('[data-card]').dataset.card && (action.ariaDisabled??'false')===String(!enabled) &&
        action.hasAttribute('href')===enabled && action.classList.contains('t-link--hover-color')===enabled
    })
  })),'each action must belong to the balance on its row')
  assert.equal(await cards.locator('[data-site-info] [data-address]:visible').count(),sites.length)
  assert.equal(await cards.locator('tbody .site-line:first-child [data-purchase]').count(),sites.length)
  assert.equal(await cards.locator('[data-site-info] [data-purchase],[data-site-info] [data-inbound],[data-site-info] [data-issue],[data-site-info] [data-transfer],[data-site-info] [data-stocktake],[data-site-info] [data-convert]').count(),0)
  assert.equal(await panel.locator('[data-site-contact]:visible').count(),sites.length)
  assert.equal(await panel.locator('[data-site-phone]:visible').count(),sites.length)
  await checkSiteLayout()
}
async function checkSiteLayout() {
  const layout=await panel.locator('[data-site-info]').evaluateAll(nodes=>nodes.map(node=>{
    const site=node.querySelector('[data-site]')
    const card=node.closest('[data-card]')
    const line=card.querySelector('tbody .site-line')
    const previous=card.previousElementSibling
    const bounds=card.getBoundingClientRect()
    const purchase=line.querySelector('[data-purchase]')
    const title=site.querySelector('.detail-site-name').getBoundingClientRect()
    const address=node.querySelector('[data-address]').getBoundingClientRect()
    const reference=getComputedStyle(node.closest('.detail-record').querySelector('.detail-ids'))
    const fields=node.querySelectorAll('[data-address],[data-site-contact],[data-site-phone]')
    const inline=field=>field.getBoundingClientRect().top<title.bottom
    return card.dataset.card===site.dataset.site && node.dataset.siteInfo===site.dataset.site &&
      card.querySelectorAll('[data-site-info]').length===1 && card.querySelectorAll('[data-site-total]').length===1 &&
      card.querySelectorAll('tfoot').length===Number(card.querySelectorAll('.site-line').length>1) &&
      (!previous || bounds.top>=previous.getBoundingClientRect().bottom+8) &&
      (address.top>=title.bottom || address.left>=title.right) && card.scrollWidth<=card.clientWidth+1 &&
      (innerWidth<1745 || Array.from(fields).every(inline)) &&
      purchase?.dataset.partOf===site.dataset.site && line.getBoundingClientRect().top>=node.getBoundingClientRect().bottom &&
      line.cells.length===5 && line.querySelector('[data-transfer]')?.dataset.source===purchase.dataset.purchase &&
      Array.from(card.querySelectorAll('.site-line')).every(row=>{
        const inbound=row.querySelector('[data-inbound]').getBoundingClientRect()
        const transfer=row.querySelector('[data-transfer]').getBoundingClientRect()
        const issue=row.querySelector('[data-issue]').getBoundingClientRect()
        const sale=row.querySelector('[data-site-sale],[data-part-sale]').getBoundingClientRect()
        const stocktake=row.querySelector('[data-stocktake]').getBoundingClientRect()
        const convert=row.querySelector('[data-convert]').getBoundingClientRect()
        return (sale.right<inbound.left || sale.bottom<=inbound.top) && inbound.right<issue.left &&
          issue.right<transfer.left && transfer.right<stocktake.left && stocktake.right<convert.left &&
          convert.right<=bounds.right && issue.height>0 &&
          [inbound,transfer,stocktake,convert].every(box=>box.top===issue.top && box.height===issue.height)
      }) &&
      Array.from(fields).every(field=>{
        const style=getComputedStyle(field)
        return field.innerText.trim() && style.fontSize===reference.fontSize && style.color===reference.color &&
          field.scrollWidth<=field.clientWidth+1 && field.scrollHeight<=field.clientHeight+1
      })
  }))
  assert.ok(layout.length && layout.every(Boolean),'address follows the site name, then the balance and transfer share the next row')
}
async function checkDistribution(names,sums) {
  assert.deepEqual(await panel.locator('[data-group]').evaluateAll(nodes=>nodes.map(n=>n.dataset.group)),scopeNames)
  const expected=[sums[0],...scopeNames.map(name=>names.includes(name)?sums[names.indexOf(name)+1]:[0,0,0])]
  assert.deepEqual((await dataRows('[data-sum-total]')).map(Number),expected.map(s=>s[0]))
  const titles=await panel.locator('.location-choice').evaluateAll(elements=>elements.map(e=>e.title))
  for (const [i,[,locked,sale]] of expected.entries())
    assert.ok(titles[i].endsWith('锁定库存 '+locked+'，可售库存 '+sale))
  for (const [total,held,sale] of sums) assert.equal(total,held+sale)
  for (const i of [0,1,2]) assert.equal(sums[0][i],sums.slice(1).reduce((sum,s)=>sum+s[i],0))
}
async function checkCounts(...byClass) {
  const overall=byClass.reduce(([sites,rows],[n,m])=>[sites+n,rows+m],[0,0])
  assert.deepEqual(await dataRows('[data-counts]'),[overall,...byClass].map(([n,m])=>n+' 处 · '+m+' 条明细'))
}
async function checkSiteHover(name) {
  await page.emulateMedia({reducedMotion:'no-preference'})
  const cards=panel.locator('#location-details [data-card]')
  const appearance=()=>cards.evaluateAll(async nodes=>{
    await Promise.all(nodes.flatMap(card=>card.getAnimations().map(animation=>animation.finished)))
    return nodes.map(card=>{
      const style=getComputedStyle(card)
      const {x,y,width,height}=card.getBoundingClientRect()
      return {background:style.backgroundColor,shadow:style.boxShadow,box:[x+scrollX,y+scrollY,width,height]}
    })
  })
  await page.mouse.move(3,3)
  const baseline=await appearance()
  assert.ok(baseline.every(c=>c.background==='rgb(255, 255, 255)' && c.shadow==='none'),'cards start white and flat')
  const card=name?panel.locator('[data-card="'+name+'"]'):cards.first()
  const lines=await card.locator('[data-part-of]').all()
  if(name) assert.ok(lines.length>1)
  else assert.equal(lines.length,1)
  const targets=[card.locator('[data-site]'),card.locator('[data-address]'),card.locator('[data-site-contact]'),
    card.locator('[data-site-phone]'),...lines,card.locator('[data-site-total]')]
  const actions=card.locator('[data-inbound],[data-issue],[data-transfer],[data-stocktake],[data-convert]')
  assert.equal(await actions.count(),lines.length*5)
  targets.push(...await actions.all())
  const index=await card.evaluate(node=>[...node.parentElement.querySelectorAll('[data-card]')].indexOf(node))
  for (const target of targets) {
    await target.hover()
    const current=await appearance()
    assert.ok(current[index].shadow.includes('rgba(0, 0, 0, 0.07)'),current[index].shadow)
    const [left,top,width,height]=baseline[index].box
    assert.deepEqual(current,baseline.map((entry,i)=>i===index?
      {...entry,shadow:current[i].shadow,box:[left-1,top-1,width,height]}:entry),
      'only the hovered card moves 1px left and up, backgrounds and adjacent cards stay unchanged')
    assert.ok(await card.locator('[data-site-info],table,tr,td').evaluateAll(nodes=>
      nodes.every(node=>getComputedStyle(node).backgroundColor==='rgba(0, 0, 0, 0)')),'the whole card shares the hover')
  }
  await page.mouse.move(3,3)
  assert.deepEqual(await appearance(),baseline)
  await page.emulateMedia({reducedMotion:'reduce'})
  await card.hover()
  assert.deepEqual((await appearance())[index].box,baseline[index].box,'reduced motion keeps the card stationary')
  await page.mouse.move(3,3)
}
async function checkParts(name,expected) {
  const parts=await panel.locator('tbody tr').evaluateAll((rows,name)=>rows.flatMap(row=>{
    const label=row.querySelector('[data-part-of]')
    if(label?.dataset.partOf!==name) return []
    const quantities=['total','locked','sale'].map(field=>Number(row.querySelector('[data-part-'+field+']').textContent))
    return [[label.innerText.trim().replace(/\s+/g,' '),...quantities]]
  }),name)
  assert.deepEqual(parts,expected)
  const card=panel.locator('[data-card="'+name+'"]')
  assert.equal(await card.count(),1)
  const site=card.locator('[data-site-info]')
  assert.equal(await site.locator('[data-site-total],[data-site-locked],[data-site-sale],[data-inbound],[data-issue],[data-transfer],[data-stocktake],[data-convert]').count(),0)
  assert.equal(await panel.locator('.site-line [data-transfer="'+name+'"]').count(),parts.length)
  const subtotal=card.locator('tfoot tr[data-subtotal-of="'+name+'"]')
  const separator=await subtotal.evaluate(row=>{
    const last=row.closest('table').tBodies[0].lastElementChild
    const group=[last,row]
    return {
      edges:[...row.cells].map(cell=>{
        const rule=getComputedStyle(cell)
        return rule.borderTopStyle==='dashed' && parseFloat(rule.borderTopWidth)>0
      }),
      connected:[1,2].every(i=>{
        const left=row.cells[i].getBoundingClientRect(),right=row.cells[i+1].getBoundingClientRect()
        return left.right===right.left && left.top===right.top
      }),
      aligned:group.every(tr=>[1,2,3].every(i=>getComputedStyle(tr.cells[i]).textAlign==='right') &&
        getComputedStyle(tr.cells[4]).textAlign==='center'),
      grouped:group.every(tr=>tr.closest('[data-card]').dataset.card===row.dataset.subtotalOf) &&
        getComputedStyle(last).backgroundColor===getComputedStyle(row).backgroundColor,
      emphasis:[1,2,3].every(i=>{
        const value=row.cells[i].querySelector('strong')??row.cells[i].firstElementChild
        const sum=getComputedStyle(value),detail=getComputedStyle(last.cells[i])
        return Number(sum.fontWeight)>Number(detail.fontWeight) && parseFloat(sum.fontSize)>parseFloat(detail.fontSize)
      }),
    }
  })
  assert.deepEqual(separator,{edges:[false,true,true,true,false],connected:true,aligned:true,grouped:true,emphasis:true})
  assert.equal(await subtotal.locator('td').first().innerText(),'')
  assert.equal(await subtotal.locator('[data-inbound],[data-issue],[data-transfer],[data-stocktake],[data-convert]').count(),0)
  assert.ok(!(await panel.innerText()).includes('小计'))
  assert.equal(await card.locator('tbody tr').count(),parts.length)
  assert.ok(await subtotal.evaluate(row=>row.getBoundingClientRect().top>=
    row.closest('table').tBodies[0].getBoundingClientRect().bottom),'subtotal follows all the balances in its card')
  const totals=await subtotal.evaluate(row=>
    ['total','locked','sale'].map(field=>Number(row.querySelector('[data-site-'+field+']').textContent)))
  assert.deepEqual(totals,[1,2,3].map(i=>parts.reduce((n,p)=>n+p[i],0)))
}
async function checkView(section) {
  const stats=await details.evaluate(d=>{
    const table=d.querySelector('#location-details,.t-table__content')
    const panel=d.querySelector('.detail-panel')
    const fields=[...d.querySelectorAll('.t-form__item .t-input')]
    const actions=d.querySelector('.filter-actions button')?.getBoundingClientRect()
    const overlap=fields.some(e=>{
      const r=e.getBoundingClientRect()
      return r.right>actions.left && r.bottom>actions.top && r.top<actions.bottom
    })
    const visible=e=>{
      const r=e.getBoundingClientRect()
      return r.left>=0 && r.right<=innerWidth+1 && r.top>=0 && r.bottom<=innerHeight+1 && r.width>0
    }
    const back=d.querySelector('[data-back-to-list]')
    const photo=d.querySelector('.detail-product img').getBoundingClientRect()
    const arrow=back.getBoundingClientRect()
    const tabs=[...d.querySelectorAll('[data-section]')].filter(visible)
    const tab=tabs.at(-1).getBoundingClientRect()
    const toolbar=d.querySelector('[data-detail-actions]')?.getBoundingClientRect()
    return {
      nav:tabs.length,
      back:visible(back) && arrow.right<=photo.left && arrow.top>=photo.top && arrow.bottom<=photo.bottom,
      oneLine:panel.dataset.current==='history' ? !toolbar : tab.right<=toolbar.left+1 && Math.abs(tab.top+tab.height/2-toolbar.top-toolbar.height/2)<2 &&
        [...d.querySelectorAll('[data-detail-actions] button')].filter(visible).length===3,
      fields:[...d.querySelectorAll('[data-balance]')].filter(visible).length,
      product:d.querySelector('.detail-ids')?.innerText,
      overflow:Math.max(0,table.scrollWidth-table.clientWidth,panel.scrollWidth-panel.clientWidth,
        document.documentElement.scrollWidth-innerWidth),overlap,
      clip:[...d.querySelectorAll('.detail-panel td, .detail-panel .detail-number, .contact-number, .location-choice')].some(e=>e.scrollWidth>e.clientWidth+1),
    }
  })
  const context=JSON.stringify([page.viewportSize().width,section,stats])
  assert.ok(stats.nav===3 && stats.fields===3 && stats.product.includes(firstId) &&
    stats.product.includes('299661241826'),context)
  assert.ok(stats.back && stats.oneLine && !stats.overlap && !stats.overflow && !stats.clip,context)
  assert.equal(await el('.detail-page-tools,.detail-page-nav').count(),0)
  assert.deepEqual(await summaryLabels(),['已购买 15','未购买 20'])
  assert.equal(await details.locator('.detail-panel table tbody').count(),section==='locations'?3:1)
  await assertSums([35,5,30])
  if(section==='locations'){
    await checkScope('总体汇总')
    assert.equal(await panel.locator('.location-totals > :first-child[data-summary]').count(),1)
    assert.equal(await panel.locator('.location-totals .summary-heading').count(),0)
    assert.equal(await panel.locator('.site-line .site-branch').count(),0)
    const markers=await details.locator('[data-purchase-status]').evaluateAll(nodes=>nodes.map(node=>{
      const icon=node.querySelector('svg[aria-hidden="true"]')
      const box=icon.getBoundingClientRect()
      const label=node.getBoundingClientRect()
      if (box.width<12 || Math.abs(box.top+box.height/2-label.top-label.height/2)>1)
        throw Error('purchase icon must be visible and aligned with its label')
      const stroke=icon.querySelector('circle[stroke],path[stroke]')
      return [node.innerText,getComputedStyle(icon).color,stroke.localName,getComputedStyle(node).backgroundColor,
        getComputedStyle(stroke).strokeDasharray]
    }))
    const [purchased,reserved]=markers
    assert.deepEqual(markers,[purchased,reserved,purchased,purchased,purchased,reserved])
    assert.notEqual(purchased[1],reserved[1])
    assert.deepEqual([purchased[2],reserved[2]],['path','circle'])
    assert.equal(purchased[4],'none')
    assert.notEqual(reserved[4],'none')
    assert.ok(markers.every(marker=>marker[3]==='rgba(0, 0, 0, 0)'))
    assert.deepEqual([purchased[0],reserved[0]],['已购买','未购买'])
    const rail=await panel.locator('.location-totals').boundingBox()
    const right=await panel.locator('#location-details').boundingBox()
    assert.ok(rail.x+rail.width<=right.x && Math.abs(rail.y-right.y)<2,'locations must have two aligned columns')
    assert.equal(await panel.locator('input,.filter-actions,.zdm-standard-query,form').count(),0)
    assert.equal(await panel.locator('[data-site]').count(),3)
    assert.equal(await panel.locator('[data-card]').count(),3)
    assert.equal(await panel.locator('tbody tr').count(),4)
    assert.equal(await panel.locator('[data-subtotal-of]').count(),1)
    assert.equal(await panel.locator('button[data-purchase],.purchase-split').count(),0)
    await checkCounts([1,1],[1,1],[1,2])
    await checkSiteColumns()
    assert.deepEqual(await dataRows('[data-site-contact]'),['许志鹏','苏雅婷','陈建辉'])
    assert.deepEqual(await dataRows('[data-site-phone]'),['100 0001 8026','100 0002 5316','100 0003 6518'])
    assert.deepEqual(await dataRows('[data-address]'),[
      '福建省泉州市晋江市内坑镇锦程物流园 2 号库',
      '福建省泉州市丰泽区东湖街道云锦家居广场 1 层 102 室',
      '福建省泉州市南安市水头镇海禾石材园 6 号库',
    ])
    await checkDistribution(['装点猫仓库','装点猫门店','供应商'],[[35,5,30],[8,2,6],[2,0,2],[25,3,22]])
    assert.deepEqual(await dataRows('[data-site-total]'),['8','2','25'])
    assert.deepEqual(await dataRows('[data-site-locked]'),['2','0','3'])
    assert.deepEqual(await dataRows('[data-site-sale]'),['6','2','22'])
    const supplied=right.width<=580?'未购买 福建石材厂':'未购买 · 福建石材厂'
    assert.deepEqual((await dataRows('[data-purchase]')).map(t=>t.trim().replace(/\s+/g,' ')),['已购买','已购买','已购买',supplied])
    await checkParts('福建石材厂仓库',[['已购买',5,1,4],[supplied,20,2,18]])
    assert.deepEqual(await details.locator('[data-split]').allInnerTexts(),['15','20'])
  } else if (section==='orders') {
    await checkOrders(5)
    const headings=(await dataRows('thead th')).join(' ')
    assert.match(headings,/发货地点.*装点猫购买/)
    assert.doesNotMatch(headings,/存放位置|库存类型/)
    assert.deepEqual(await dataRows('[data-purchase-status]'),['已购买','已购买','未购买'])
    assert.equal(await panel.locator('[data-purchase-status] .purchased').count(),2)
    assert.equal(await panel.locator('[data-purchase-status] .reserved').count(),1)
    assert.ok((await panel.locator('tbody tr').last().innerText()).includes('福建石材厂'))
  } else {
    await checkHistoryRows()
    const transfer=panel.locator('tbody tr:has([data-direction])')
    assert.deepEqual(await transfer.locator('[data-direction]').allInnerTexts(),['调出','调入'])
    assert.deepEqual(await transfer.locator('[data-warehouse]').allInnerTexts(),['福建石材厂仓库','装点猫中心仓'])
    assert.deepEqual(await transfer.locator('[data-delta]').allInnerTexts(),['-2','+2'])
    const conversion=panel.locator('tbody tr:has([data-change="1"])')
    assert.equal(await conversion.locator('[data-delta]').innerText(),'2')
    assert.match(await conversion.innerText(),/供货方 · 福建石材厂/)
  }
}
async function reviewNarrowDetail() {
  await page.setViewportSize({width:639,height:860})
  await showDetail('finished',firstId)
  await page.reload()
  for (const width of [639,768,943,944,960,1184,1745]) {
    await page.setViewportSize({width,height:860})
    await settle()
    await checkSiteLayout()
    if(width===639) await detailShot('detail-639')
    const view=await details.evaluate(root=>{
      const box=selector=>root.querySelector(selector).getBoundingClientRect()
      const product=box('.detail-product'), totals=box('.detail-balances'), head=box('[data-overview]')
      const sheet=box('#location-details'), summary=box('.location-totals')
      const bar=box('[data-detail-actions]'), last=box('[data-section="history"]')
      const targets=root.querySelectorAll('[data-back-to-list],.detail-product img,.detail-title > *,'+
        '.detail-ids > span,.detail-split > span,[data-balance],[data-section],[data-detail-actions] button')
      const clipped=[...targets].filter(el=>{
        const r=el.getBoundingClientRect()
        return r.left<head.left-1 || r.right>head.right+1 || r.bottom>head.bottom+1 ||
          r.top<head.top-1 || r.width===0 || el.scrollWidth>el.clientWidth+1
      }).map(el=>el.innerText||el.tagName)
      const table=root.querySelector('#location-details')
      return {
        clipped,
        separate:product.right<=totals.left || product.bottom<=totals.top,
        actions:last.right<=bar.left || last.bottom<=bar.top,
        stacked:product.bottom<=totals.top && last.bottom<=bar.top && summary.bottom<=sheet.top,
        tableOverflow:table.scrollWidth-table.clientWidth,
      }
    })
    assert.deepEqual(view,{clipped:[],separate:true,actions:true,stacked:width<944,tableOverflow:0},JSON.stringify({width,view}))
    await assertSums([35,5,30])
    assert.deepEqual(await summaryLabels(),['已购买 15','未购买 20'])
    if (width===639) {
      await chooseScope('供应商')
      await checkParts('福建石材厂仓库',[['已购买',5,1,4],['未购买 福建石材厂',20,2,18]])
      assert.ok(await panel.locator('[data-part-of] .provider').evaluate(node=>{
        const status=node.closest('[data-part-of]').querySelector('[data-purchase-status]')
        return node.getBoundingClientRect().top>=status.getBoundingClientRect().bottom &&
          node.clientHeight<=parseFloat(getComputedStyle(node).lineHeight)
      }),'the provider fits on one line below the purchase status')
      await chooseScope('总体汇总')
      await switchTo('orders')
      await switchTo('history')
      await assertSums([35,5,30])
      await checkHistoryRows()
      await checkHistoryPin()
      await switchTo('locations')
      await detailAction('入库')
      await click(dialog,'取消')
      await el(dialog).waitFor({state:'hidden'})
    }
  }
  assert.deepEqual(errors,[])
  console.log('OK: product, inventory, tabs, actions, summary and table fit from 639px to desktop')
}
async function renderDetail(width,height,capture) {
  await page.setViewportSize({width,height})
  await showDetail('finished',firstId)
  for (const section of areas) {
    if (section!=='locations') await switchTo(section)
    await page.waitForFunction(()=>document.querySelector('.detail-panel tbody tr'))
    await checkView(section)
    assert.equal(await el('[data-design-switch],.t-drawer,.warehouse-panel,.contact-panel').count(),0)
    assert.equal(page.url(),stockView('finished',firstId,section))
    if (capture) await detailShot(detailImages[section])
    if (section==='history') await checkHistoryPin(capture)
    if (capture && section==='history') {
      assert.ok(await panel.locator('.filter-fields').evaluate(fields=>
        getComputedStyle(fields).gridTemplateColumns.split(' ').length===3 &&
        fields.querySelectorAll('.t-form__item').length===2))
      const firstNote=panel.locator('[data-change-note]').first()
      await firstNote.hover()
      await page.waitForFunction(()=>{
        const note=document.querySelector('[data-change-note]').closest('tr')
        const color=row=>getComputedStyle(row).backgroundColor
        return color(note)===color(note.previousElementSibling) &&
          color(note)===color(note.previousElementSibling.previousElementSibling) && color(note)!==color(note.nextElementSibling)
      })
      await page.mouse.move(3,3)
    }
    if (capture && section==='locations') {
      await checkSiteHover()
      await checkSiteHover('福建石材厂仓库')
      const link=panel.locator('[data-transfer="福建石材厂仓库"]').last()
      const normal=await link.evaluate(e=>getComputedStyle(e).color)
      await link.hover()
      await page.waitForFunction(({key,normal})=>{
        const e=document.querySelector('[data-transfer][data-source="'+key+'"]')
        return getComputedStyle(e).color!==normal
      },{key:await link.getAttribute('data-source'),normal})
      assert.ok(await link.evaluate(e=>e.classList.contains('t-link--hover-color') &&
        getComputedStyle(e).textDecorationLine==='none' && getComputedStyle(e,'::after').content==='none'))
      await page.emulateMedia({reducedMotion:'no-preference'})
      await detailShot('distribution-hover',panel.locator('[data-card="泉州旗舰店"]'))
      await page.emulateMedia({reducedMotion:'reduce'})
    }
    if (width===960 && section==='orders') await detailShot('detail-narrow')
  }
  console.log('OK: selected top navigation and three panels',width)
}
async function listToDetail(kind,id,sku) {
  const link=el('[data-detail="'+id+'"]')
  assert.equal(await link.getAttribute('href'),'#'+kind+'/'+id+'/locations')
  await link.click()
  await details.locator('[data-current="locations"]').waitFor()
  assert.equal(await details.getAttribute('data-spec'),id)
  assert.ok((await details.innerText()).includes(sku))
  await switchTo('orders')
  await switchTo('history')
  await backToList()
  await link.waitFor()
  await page.waitForFunction(id=>document.activeElement?.getAttribute('data-detail')===id,id)
}
async function reviewDetails(){
  await ready()
  await renderDetail(1745,860,true)
  await showDetail('parts',partId,'orders')
  await assertSums([80,12,68])
  assert.deepEqual(await summaryLabels(),['已购买 30','未购买 50'])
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
  const orderInput=panel.getByPlaceholder('请输入订单号',{exact:true})
  await orderInput.fill(pageTwo[0].trim())
  await orderInput.press('Enter')
  await panel.getByText(/共\s*1\s*条数据/).waitFor()
  await switchTo('history')
  assert.equal((await dataRows('[data-change]')).length,1)
  await filterMovement('出库')
  await panel.getByText(/共\s*2\s*条数据/).waitFor()
  assert.deepEqual(await dataRows('[data-type]'),['出库','出库'])
  assert.equal(await panel.locator('[data-change-note]').count(),2)
  await action('重置')
  await panel.getByText(/共\s*32\s*条数据/).waitFor()
  await panel.locator('.t-pagination__select').click()
  await el('.t-select__list:visible').getByText(/^20\s*条/).click()
  await page.waitForFunction(()=>document.querySelectorAll('[data-change]').length===20)
  await panel.locator('[data-change]').last().scrollIntoViewIfNeeded()
  await page.waitForFunction(()=>{
    const box=selector=>document.querySelector(selector).getBoundingClientRect()
    const query=box('.movement-list .zdm-official-list-page__grid-filters')
    return scrollY>0 && Math.abs(box('[data-overview]').bottom-query.top)<=1 &&
      Math.abs(query.bottom-box('.movement-list thead').top)<=1
  })
  const bottomNav=await details.locator('[data-section="orders"]').boundingBox()
  assert.ok(bottomNav.y>=64 && bottomNav.y<300)
  await switchTo('orders')
  assert.equal(await orderInput.inputValue(),pageTwo[0].trim())
  await checkOrders(1)
  await action('重置')
  await panel.getByText(/共\s*12\s*条数据/).waitFor()
  console.log('OK: independent pages, queries, period, type, sticky switch from 20 rows')
  await showDetail('finished',firstId)
  assert.equal(await panel.locator('[data-site-info="福建石材厂仓库"] [data-address]').innerText(),'福建省泉州市南安市水头镇海禾石材园 6 号库')
  await filterDispatch('福建石材厂仓库')
  await assertSums([35,5,30])
  await checkOrders(3)
  assert.deepEqual(await dataRows('[data-purchase-status]'),['已购买','未购买'])
  const orderNumber=await panel.locator('[data-order]').first().getAttribute('data-order')
  await orderInput.fill('林晓岚')
  await action('查询')
  await panel.getByText('没有符合条件的记录',{exact:true}).waitFor()
  await orderInput.fill(' '+orderNumber.toLowerCase()+' ')
  await action('查询')
  await checkOrders(1)
  assert.equal(await panel.locator('[data-responsible]').innerText(),'林晓岚')
  assert.equal(await panel.locator('[data-phone]').innerText(),'100 0000 7653')
  assert.equal(await panel.getByRole('button',{name:/复制.*电话/}).count(),0)
  await details.getByRole('button',{name:/复制订单号/}).click()
  const one=await copied()
  assert.equal(one,await panel.locator('[data-order]').getAttribute('data-order'))
  await action('重置')
  await panel.getByText(/共\s*3\s*条数据/).waitFor()
  await checkOrders(5)
  await switchTo('locations')
  await switchTo('history')
  await checkHistoryRows()
  await filterMovement('购买变更')
  await panel.getByText(/共\s*6\s*条数据/).waitFor()
  assert.deepEqual(await dataRows('[data-type]'),Array(5).fill('购买变更'))
  assert.deepEqual(await dataRows('[data-purchase-status]'),Array(5).fill(['未购买','已购买']).flat())
  await action('重置')
  await filterMovement('出库')
  await panel.getByText(/共\s*10\s*条数据/).waitFor()
  await switchTo('locations')
  assert.deepEqual(await dataRows('[data-site-total]'),['8','2','25'])
  await switchTo('orders')
  await checkOrders(5)
  await orderInput.fill(orderNumber.slice(-6))
  await action('查询')
  await panel.getByText(/共\s*1\s*条数据/).waitFor()
  await checkOrders(1)
  await switchTo('history')
  await panel.getByText(/共\s*10\s*条数据/).waitFor()
  await action('重置')
  await panel.getByText(/共\s*33\s*条数据/).waitFor()
  await switchTo('orders')
  assert.equal(await orderInput.inputValue(),orderNumber.slice(-6))
  await checkOrders(1)
  await switchTo('locations')
  assert.match(await panel.locator('[data-address]').first().innerText(),/晋江市/)
  console.log('OK: order number only, dispatch location, copy, phone, independent movement filters, paired purchase icons and notes')

  await showDetail('finished','299655204765','orders')
  await assertSums([8,8,0])
  await checkOrders(8)
  assert.ok(await details.locator('[data-balance="available"]').evaluate(e=>e.classList.contains('detail-zero')))
  await switchTo('locations')
  assert.ok(await panel.locator('[data-transfer]').count()>0)
  assert.equal(await panel.locator('[data-transfer]:not([aria-disabled="true"])').count(),0)
  await showDetail('parts','299657865353','orders')
  await assertSums([14,0,14])
  await details.getByText(/暂无锁定订单/).waitFor()
  await showDetail('parts','299660235181','orders')
  await assertSums([3,1,2])
  assert.equal(await details.locator('[data-phone]').innerText(),'暂未登记')
  await showDetail('parts','299660235178')
  await assertSums([0,0,0])
  await details.getByText(/暂无库存$/).waitFor()
  await switchTo('history')
  await details.getByText(/暂无库存变动记录/).waitFor()
  await showDetail('parts',partId)
  await assertSums([80,12,68])
  assert.equal(await panel.locator('[data-site]').count(),3)
  await showDetail('parts','299657865352','orders')
  await assertSums([24,4,20])
  await checkOrders(4)
  await showDetail('parts','299657865353')
  await assertSums([14,0,14])
  assert.deepEqual(await dataRows('[data-site-total]'),['14'])
  await checkCounts([0,0],[0,0],[1,2])
  await checkParts('泉州五金厂仓库',[['已购买',10,0,10],['未购买 · 泉州五金厂',4,0,4]])
  await checkSiteHover('泉州五金厂仓库')
  await checkTransfer('泉州五金厂仓库','装点猫中心仓','已购买',10,3)
  await ready()
  await openDetail()
  await detailAction('出库')
  await source(1)
  await fill(2)
  await submit('确认出库')
  await assertSums([33,5,28])
  await switchTo('history')
  assert.equal(await panel.locator('[data-change-note="0"]').count(),0)
  assert.equal(await panel.locator('[data-change-note="1"]').innerText(),'备注：中心仓补货')
  assert.equal((await dataRows('[data-type]'))[0],'出库')
  assert.equal((await dataRows('[data-delta]'))[0],'-2')
  await backToList()
  await balances(first,[33,5,28])
  await toPage(2)
  await el('[data-detail="299652854489"]').click()
  await details.waitFor()
  await assertSums([12,3,9])
  await switchTo('orders')
  await backToList()
  await el('[data-detail="299652854489"]').waitFor()
  await rowCount(2)
  await menu(parts)
  await search('299660235178')
  await rowCount(1)
  await openReceipt('P200378')
  await buyAt('供应商','泉州五金厂仓库','泉州五金厂')
  await fill(7)
  await submit()
  await el('[data-detail="299660235178"]').click()
  await details.waitFor()
  await assertSums([7,0,7])
  assert.ok((await details.innerText()).includes('泉州五金厂仓库'))
  await switchTo('history')
  assert.deepEqual(await dataRows('[data-type]'),['入库'])
  assert.deepEqual(await dataRows('[data-delta]'),['+7'])
  await backToList()
  await details.waitFor({state:'hidden'})
  await rowCount(1)
  assert.equal(await product.inputValue(),'299660235178')
  console.log('OK: held, empty, missing phone, list state, receipt and issue in history')
  await page.reload()
  for (const width of [1366,1280,960]) await renderDetail(width,800,false)
  await showDetail('finished',firstId,'history')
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
  // Previous gallery and bookmarked links should still reach the single working preview.
  await page.goto(new URL('details.html',dir).href)
  await el('[data-detail="'+firstId+'"]').waitFor()
  assert.equal(page.url(),url)
  await search('299661241826')
  await rowCount(2)
  await listToDetail('finished',firstId,'岩板圆餐桌')
  await rowCount(2)
  assert.equal(await product.inputValue(),'299661241826')
  await menu(parts)
  await listToDetail('parts',partId,'岩板餐桌底座')
  await rowCount(10)
  await menu(finished)
  await rowCount(2)
  await page.goto(url+'#finished/'+firstId+'/1/locations')
  await details.locator('[data-current="locations"]').waitFor()
  await switchTo('history')
  assert.equal(page.url(),stockView('finished',firstId,'history'))
  await page.goto(url+'#parts/'+partId+'/5/orders')
  await details.locator('[data-current="orders"]').waitFor()
  await assertSums([80,12,68])
  assert.equal(await el('[data-design-switch],.t-drawer').count(),0)
  assert.deepEqual(errors,[])
  console.log('OK: one preview, both menus, list state, focus, direct and legacy links')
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
  await openReceipt(held)
  await buyAt('装点猫仓库','装点猫中心仓')
  await fill(3)
  await submit()
  await balances(held,[11,8,3])
  await openDetail(held)
  await detailAction('出库')
  await fill(3)
  await submit('确认出库')
  await assertSums([8,8,0])
  await backToList()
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
  await openReceipt(leg)
  await buyAt('供应商','泉州五金厂仓库','泉州五金厂')
  await fill(5)
  await submit()
  await balances(leg,[5,0,5])
  await menu(finished)
  await number(first,35)
  assert.equal(await product.inputValue(),'')
  await search('圆餐桌')
  assert.equal(await el('[data-total]').count(),2)
  await openDetail()
  await detailAction('出库')
  await source(1)
  await fill(5)
  await el(dialog+' .t-form-item__quantity').getByText('超过可出库数量',{exact:true}).waitFor()
  assert.equal(await el(dialog+' #issue-limit').innerText(),'/4（可出库数）')
  assert.ok(await el(dialog).getByRole('button',{name:'确认出库'}).isDisabled())
  await fill(2)
  await submit('确认出库')
  await backToList()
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
  await dismissOverlay(el('.t-dialog:visible'))
  await balances(leg,[5,0,5])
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
    await openReceipt(leg)
    await click(dialog,'取消')
    await number(leg,0)
  }
  assert.deepEqual(errors,[])
  console.log('OK: native list, page scroll, fixed header, warning on zero only, unified search, total, held, available, issue limits, product and spec IDs, pagination and page sizes, headings, all rows, numeric values, two menus, history navigation, separate searches, inbound, outbound, preservation, zero and reset')
}

async function dismissOverlay(modal) {
  await modal.waitFor()
  await settle()
  const {x,y,height}=await modal.boundingBox()
  assert.ok(x>0)
  await page.mouse.click(x/2,y+height/2)
  await modal.waitFor({state:'hidden'})
}
async function dialogShot(name,selector=dialog){
  await settle()
  await page.waitForFunction(()=>!document.querySelector('.t-message'))
  const viewport=page.viewportSize()
  const bounds=await el(selector).boundingBox()
  assert.ok(bounds.y>=0 && bounds.y+bounds.height<=viewport.height)
  assert.ok(await el(selector+' .t-dialog__body').evaluate(e=>e.scrollWidth<=e.clientWidth && e.scrollHeight<=e.clientHeight+1))
  await page.screenshot({path:fileURLToPath(new URL(name+'.png',dir)),animations:'disabled'})
  shotSizes[name]=[viewport.width,viewport.height]
  shots.push(name)
}
const selectPartner=async name=>{
  await el(dialog+' input[placeholder="请选择供货方"]').click()
  await click('.t-select__list:visible',name)
}
const detailAction=async label=>{
  await click('[data-detail-actions]',label)
  await el(dialog).waitFor()
}
const split=async totals=>assert.deepEqual((await details.locator('[data-split]').allInnerTexts()).map(Number),totals)
const preview=async pairs=>assert.deepEqual(await el(dialog+' [data-preview]').evaluateAll(lines=>
  lines.map(line=>[...line.querySelectorAll('span,strong')].map(n=>Number(n.innerText)))),pairs)
async function reviewOperations(){
  const update='购买变更',own='装点猫自有',external='非装点猫自有'
  const factory='福建石材厂',site=factory+'仓库',store='泉州旗舰店',partner='悦居家居合作店'
  const zeroPart='P200378',zeroPartId='299660235178'
  await page.setViewportSize({width:1745,height:860})
  await page.goto(url)
  await page.reload()
  await ready()
  for(const [key,a,b] of [['total',15,20],['locked',3,2],['available',12,18]]) {
    await el('[data-'+key+'="'+first+'"]').hover()
    const hint=page.getByText(own+' '+a+' '+external+' '+b,{exact:true})
    await hint.waitFor()
    await page.mouse.move(3,3)
    await hint.waitFor({state:'hidden'})
  }
  await openReceipt()
  await beginReceipt('未购买')
  await el('#purchase-warning').waitFor()
  await click('[data-place]','供应商')
  await fill(3)
  await click(dialog,'确认保存')
  await el(dialog).getByText('请选择供货方',{exact:true}).waitFor()
  await selectUnit('provider','供应商',factory)
  assert.equal(await el('[data-organisation] input').inputValue(),factory)
  await chooseSite(site)
  assert.equal(await el(dialog+' [data-before]').innerText(),'35')
  assert.equal(await el(dialog+' [data-after]').innerText(),'38')
  assert.equal(await el(dialog+' .t-form-item__quantity .t-input').innerText(),'')
  assert.match(await el(dialog+' .receipt-total').innerText(),/张$/)
  await el(dialog+' textarea').fill('工厂为装点猫单独预留')
  await el('.receipt-product').click()
  await dialogShot('receipt')
  await submit()
  await balances(first,[38,5,33])
  await el('[data-detail="'+firstId+'"]').click()
  await details.locator('[data-current="locations"]').waitFor()
  await split([15,23])
  await switchTo('history')
  await filterMovement('入库')
  assert.equal(await panel.locator('[data-change-note]').first().innerText(),'备注：工厂为装点猫单独预留')
  assert.deepEqual((await siteFlows())[0],[25,28])
  assert.match(await panel.locator('tbody tr').first().innerText(),/供货方 · 福建石材厂/)
  await switchTo('locations')
  await detailAction(update)
  await source(2)
  assert.equal(await el(dialog+' [data-target]').innerText(),own)
  await fill(22)
  await el(dialog).getByText(/已锁定 2 张，本次最多可变更 21 张/).waitFor()
  assert.ok(await el(dialog).getByRole('button',{name:'确认保存'}).isDisabled())
  await fill(3)
  await preview([[23,20],[5,8]])
  await el(dialog+' input[placeholder*="备注"]').fill('已买入，继续寄存')
  await dialogShot('change-type')
  await page.setViewportSize({width:1280,height:720})
  await el(dialog+' .select-source').waitFor()
  await preview([[23,20],[5,8]])
  await dialogShot('change-compact')
  await submit()
  await assertSums([38,5,33])
  await split([18,20])
  assert.deepEqual(await dataRows('[data-site-total]'),['8','2','28'])
  await checkParts('福建石材厂仓库',[['已购买',8,1,7],['未购买 · 福建石材厂',20,2,18]])
  await switchTo('orders')
  await checkOrders(5)
  await page.setViewportSize({width:1745,height:860})
  await switchTo('history')
  assert.equal((await dataRows('[data-type]'))[0],update)
  const changed=panel.locator('tbody tr').first()
  assert.deepEqual(await changed.locator('[data-purchase-status]').allInnerTexts(),['未购买','已购买'])
  assert.equal(await changed.locator('[data-delta]').innerText(),'3')
  assert.deepEqual((await siteFlows())[0],[28,28])
  assert.equal(await panel.locator('[data-change-note="0"]').innerText(),'备注：已买入，继续寄存')
  await switchTo('locations')
  await detailAction('出库')
  await source(1)
  await fill(3)
  assert.equal(await el(dialog).locator('.stock-effect,[data-preview]').count(),0)
  await el(dialog+' textarea[placeholder="请输入备注"]').fill('工厂仓发货')
  await dialogShot('issue')
  await submit('确认出库')
  await assertSums([35,5,30])
  await split([15,20])
  await switchTo('history')
  assert.deepEqual((await dataRows('[data-type]')).slice(0,3),['出库',update,'入库'])
  assert.deepEqual((await dataRows('[data-delta]')).slice(0,3),['-3','3','+3'])
  assert.deepEqual((await siteFlows()).slice(0,3),[[28,25],[28,28],[25,28]])
  await detailShot('flow-ledger')
  await backToList()
  await balances(first,[35,5,30])
  console.log('OK: factory reservation, controlled stock, locked limit, type conversion and issue')

  await menu(parts)
  await balances(zeroPart,[0,0,0])
  await openReceipt(zeroPart)
  await buyAt('装点猫门店',store)
  await fill(7)
  await submit()
  await balances(zeroPart,[7,0,7])
  await openDetail(zeroPart)
  await detailAction(update)
  assert.equal(await el(dialog+' [data-target]').innerText(),external)
  await selectPartner(partner)
  await fill(4)
  await preview([[7,3],[0,4]])
  await click(dialog,'取消')
  await assertSums([7,0,7])
  await split([7,0])
  await detailAction(update)
  await selectPartner(partner)
  await fill(4)
  await dialogShot('parts-change')
  await submit()
  await assertSums([7,0,7])
  await backToList()
  await balances(zeroPart,[7,0,7])
  await el('[data-detail="'+zeroPartId+'"]').click()
  await details.locator('[data-current="locations"]').waitFor()
  await split([3,4])
  assert.deepEqual(await dataRows('[data-site-total]'),['7'])
  await checkCounts([0,0],[1,2],[0,0])
  await checkParts('泉州旗舰店',[['已购买',3,0,3],['未购买 · '+partner,4,0,4]])
  assert.match(await panel.locator('[data-address]').innerText(),/云锦家居/)
  await detailShot('parts-store')
  await switchTo('history')
  assert.deepEqual(await dataRows('[data-type]'),[update,'入库'])
  assert.equal(await panel.locator('[data-change-note]').count(),0)
  await switchTo('locations')
  await page.setViewportSize({width:1280,height:720})
  await detailAction(update)
  await el(dialog+' .select-source').click()
  await el('.t-select__list:visible').getByText(new RegExp(partner)).click()
  await fill(1)
  await preview([[4,3],[3,4]])
  await submit()
  await split([4,3])
  await detailAction('出库')
  await el(dialog+' .select-source').click()
  await el('.t-select__list:visible').getByText(new RegExp(partner)).click()
  await fill(3)
  const longNote='备货'.repeat(20)+'A'.repeat(160)
  await el(dialog+' textarea[placeholder="请输入备注"]').fill(longNote)
  await submit('确认出库')
  await assertSums([4,0,4])
  await split([4,0])
  await switchTo('history')
  assert.deepEqual(await dataRows('[data-type]'),['出库',update,update,'入库'])
  assert.deepEqual(await dataRows('[data-delta]'),['-3','1','4','+7'])
  assert.deepEqual(await dataRows('[data-purchase-stage]'),['变更前','变更后','变更前','变更后'])
  assert.deepEqual(await dataRows('[data-purchase-stage] + [data-purchase-status]'),['未购买','已购买','已购买','未购买'])
  assert.deepEqual(await siteFlows(),[[7,4],[7,7],[7,7],[0,7]])
  assert.deepEqual(await dataRows('[data-change-note]'),['备注：'+longNote])
  assert.ok(await panel.locator('[data-change-note]').evaluate(e=>
    e.scrollWidth<=e.clientWidth && e.clientHeight>parseFloat(getComputedStyle(e).lineHeight)))
  await switchTo('locations')
  assert.deepEqual(await dataRows('[data-site-total]'),['4'])
  await backToList()
  await balances(zeroPart,[4,0,4])
  await click('.sample-tools','重置体验')
  await click('.t-dialog:visible','确认重置')
  await balances(zeroPart,[0,0,0])
  await menu(finished)
  await balances(first,[35,5,30])
  assert.deepEqual(errors,[])
  console.log('OK: empty accessory, store position, separate partner, cancel, both directions, compact picker, reset')
}

async function checkStockNote(modal) {
  const note=modal.getByPlaceholder('请输入备注',{exact:true})
  const count=modal.locator('.t-textarea__limit')
  assert.equal(await note.getAttribute('maxlength'),'200')
  assert.equal(await count.textContent(),'0/200')
  const height=(await note.boundingBox()).height
  const sample='请核对商品规格和库存数量。'.repeat(20).slice(0,200)
  assert.equal(sample.length,200)
  await note.focus()
  await page.keyboard.insertText(sample+'多余内容')
  await settle()
  assert.equal(await note.inputValue(),sample)
  assert.equal(await count.textContent(),'200/200')
  assert.ok((await note.boundingBox()).height>height)
  assert.ok(await modal.evaluate(root=>{
    const text=root.querySelector('textarea')
    const area=text.getBoundingClientRect(),count=root.querySelector('.t-textarea__limit').getBoundingClientRect()
    return text.scrollHeight<=text.clientHeight+1 && count.top>=area.bottom-parseFloat(getComputedStyle(text).paddingBottom) &&
      count.right<=area.right && count.bottom<=area.bottom && root.querySelector('.t-dialog__footer').getBoundingClientRect().bottom<=innerHeight
  }))
}

const transferForm=el('.transfer-preview:visible')
const transferConfirm=el('.zdm-admin-confirm-dialog:visible').filter({has:el('[data-transfer-review]')})
const transferButton=transferForm.getByRole('button',{name:'确认调拨',exact:true})
async function checkTransferLayout(manual=false) {
  assert.equal(await transferForm.locator('.stock-effect,[data-preview]').count(),0)
  assert.deepEqual(await transferForm.locator('.t-dialog__footer button').allInnerTexts(),['取消','确认调拨'])
  const metrics=await transferForm.evaluate(modal=>{
    const rows=[...modal.querySelectorAll('.transfer-source dd, .t-form > .t-form__item')]
      .map(row=>row.getBoundingClientRect())
    const left=modal.querySelector('.transfer-pickers').getBoundingClientRect().left
    return {
      gaps:rows.slice(1).map((row,i)=>Math.round(row.top-rows[i].bottom)),
      aligned:rows.slice(0,2).every(row=>Math.abs(row.left-left)<1),
      sourceLine:rows[0].height,
      height:modal.getBoundingClientRect().height,
    }
  })
  assert.deepEqual(metrics.gaps,Array(manual?7:5).fill(24))
  assert.ok(metrics.aligned)
  assert.equal(metrics.sourceLine,22)
  return metrics.height
}
const transferSuccess=el('.t-message:visible').filter({hasText:'调拨成功'})
const confirmTransfer=async amount=>{
  await transferButton.click()
  await transferConfirm.waitFor()
  assert.equal(await el('.t-dialog:visible').count(),1)
  assert.equal(await transferForm.count(),0)
  await transferConfirm.getByText('是否调拨库存？',{exact:true}).waitFor()
  assert.equal(await transferConfirm.locator('[data-transfer-review] dd strong').innerText(),String(amount))
}
const cancelTransferConfirmation=async()=>{
  await transferConfirm.getByRole('button',{name:'取消',exact:true}).click()
  await transferForm.waitFor()
  assert.equal(await el('.t-dialog:visible').count(),1)
  assert.equal(await transferConfirm.count(),0)
}
async function checkTransfer(from,to,choice,limit,amount,capture=false) {
  const before=await dataRows('[data-site-total]')
  const row=panel.locator('tbody tr').filter({has:el('[data-purchase]').filter({hasText:choice})})
  const entry=row.locator('[data-transfer="'+from+'"]')
  const key=await entry.getAttribute('data-source')
  await entry.click()
  const modal=transferForm
  await modal.getByText('调拨库存',{exact:true}).waitFor()
  assert.equal(await modal.locator('[data-transfer-from]').innerText(),from)
  assert.equal(await modal.getByPlaceholder('请选择调出库存').count(),0)
  const source=modal.locator('[data-transfer-source] [data-purchase]')
  assert.equal(await source.getAttribute('data-purchase'),key)
  assert.equal((await source.innerText()).trim().replace(/\s+/g,' '),choice)
  assert.equal(await modal.locator('#transfer-limit').innerText(),'/'+limit+'（可调拨数）')
  assert.equal(await modal.locator('[data-place] input:checked').count(),0)
  assert.ok(await modal.locator('[data-site] input').isDisabled())
  await click(dialog+' [data-place]','装点猫仓库')
  await modal.locator('[data-site] input').click()
  assert.equal(await el('.t-select__list:visible').getByText(from,{exact:true}).count(),0)
  await click('.t-select__list:visible',to)
  await fill(0)
  assert.equal(await modal.getByPlaceholder('请输入调拨数量').inputValue(),'')
  await fill(limit+1)
  assert.equal(await modal.locator('[data-preview]').count(),0)
  const height=await checkTransferLayout()
  await fill(amount)
  assert.equal(await checkTransferLayout(),height)
  assert.equal(await modal.getByPlaceholder('请输入调拨数量').inputValue(),String(amount))
  if(capture) {
    const note=modal.getByPlaceholder('请输入备注',{exact:true})
    const remark='请在到货前联系中心仓收货人'
    await note.fill(remark)
    await dialogShot('transfer-preview')
    await confirmTransfer(amount)
    await transferConfirm.getByText(remark,{exact:true}).waitFor()
    await dialogShot('transfer-confirm','.zdm-admin-confirm-dialog:visible')
    await dismissOverlay(transferConfirm)
    await modal.waitFor()
    assert.equal(await el('.t-dialog:visible').count(),1)
    assert.equal(await note.inputValue(),remark)
    assert.equal(await modal.locator('[data-site] input').inputValue(),to)
    assert.equal(await modal.getByPlaceholder('请输入调拨数量').inputValue(),String(amount))
    assert.equal(await checkTransferLayout(),height)
  }
  await click(dialog,'取消')
  await modal.waitFor({state:'hidden'})
  assert.deepEqual(await dataRows('[data-site-total]'),before)
}

async function checkTransferOverflow(value) {
  const row=transferForm.locator('.t-form-item__quantity')
  await row.getByText('超过可调拨数量',{exact:true}).waitFor()
  assert.equal(await transferForm.locator('.t-form__item.t-is-error').count(),1)
  assert.equal(await transferForm.locator('.t-form-item__quantity.t-is-error').count(),1)
  assert.equal(await row.locator('input').inputValue(),String(value))
  assert.ok(await transferButton.isDisabled())
  assert.equal(await transferConfirm.count(),0)
  assert.equal(await el('.t-message:visible').count(),0)
}

async function reviewInventoryOverlays() {
  await page.setViewportSize({width:1745,height:860})
  await ready()
  await openReceipt()
  await buyAt('装点猫仓库','装点猫中心仓')
  await fill(2)
  await dismissOverlay(el(dialog))
  await balances(first,[35,5,30])
  await openDetail()
  await detailAction('购买变更')
  await dismissOverlay(el(dialog))
  await panel.locator('[data-issue="装点猫中心仓"]').click()
  await fill(1)
  await dismissOverlay(el(dialog))
  await panel.locator('[data-transfer="装点猫中心仓"]').click()
  await transferForm.waitFor()
  const initialHeight=await checkTransferLayout()
  assert.equal(await transferForm.locator('#transfer-limit').innerText(),'/6（可调拨数）')
  await fill(7)
  await checkTransferOverflow(7)
  assert.equal(await checkTransferLayout(),initialHeight)
  await dialogShot('transfer-invalid')
  await fill(6)
  assert.ok(await transferButton.isEnabled())
  assert.equal(await transferForm.locator('.t-is-error').count(),0)
  assert.equal(await checkTransferLayout(),initialHeight)
  await fill(7)
  await checkTransferOverflow(7)
  await fill('')
  assert.ok(await transferButton.isEnabled())
  assert.equal(await transferForm.locator('.t-is-error').count(),0)
  await dismissOverlay(transferForm)
  assert.equal(await el('.t-dialog:visible,.t-message:visible').count(),0)
  assert.deepEqual(await dataRows('[data-site-total]'),['8','2','25'])
  await assertSums([35,5,30])
  await split([15,20])
  console.log('OK: inventory overlays cancel without saving, immediate limit feedback before place selection, correction and clearing')
}

async function reviewTransferFlow() {
  await page.setViewportSize({width:1184,height:860})
  await showDetail('finished',firstId)
  await page.reload()
  const source='福建石材厂仓库', target='装点猫中心仓'
  await switchTo('orders')
  const heldOrders=await dataRows('[data-order]')
  await checkOrders(5)
  await switchTo('locations')
  const modal=transferForm
  const input=modal.getByPlaceholder('请输入调拨数量')
  await checkTransfer(source,target,'未购买 · 福建石材厂',18,3,true)
  await panel.locator('[data-transfer="'+source+'"]').last().click()
  await modal.waitFor()
  const note=modal.getByPlaceholder('请输入备注',{exact:true})
  assert.equal(await note.inputValue(),'')
  const emptyHeight=await checkTransferLayout()
  await checkStockNote(modal)
  await note.fill('')
  await settle()
  assert.equal(await checkTransferLayout(),emptyHeight)
  assert.equal(await modal.getByText(/填好后可预览|关闭后不保存/).count(),0)
  const suffix=modal.locator('#transfer-limit')
  assert.ok(await suffix.evaluate(e=>{
    const input=e.closest('.t-input').querySelector('input')
    return input.getBoundingClientRect().right<=e.getBoundingClientRect().left+1 &&
      !e.isContentEditable && parseFloat(getComputedStyle(e).fontSize)<parseFloat(getComputedStyle(input).fontSize)
  }))
  for (const invalid of ['0','-3','0.5','1.5','1e2','01','abc',' 3 ']){
    await input.fill(invalid)
    assert.equal(await input.inputValue(),'',invalid)
  }
  await input.pressSequentially('10')
  assert.equal(await input.inputValue(),'10')
  await input.fill('')
  await transferButton.click()
  await modal.getByText('请选择调入地点',{exact:true}).waitFor()
  await modal.getByText('请输入调拨数量',{exact:true}).waitFor()
  assert.equal(await modal.locator('.t-form__item.t-is-error').count(),2)
  assert.equal(await checkTransferLayout(),emptyHeight)
  const toast=el('.t-message:visible').filter({hasText:'表单校验未通过，请检查标红字段'})
  await toast.waitFor()
  assert.equal(await toast.count(),1)
  await click(dialog+' [data-place]','供应商')
  assert.equal(await modal.locator('[data-organisation] input').inputValue(),'福建石材厂')
  await modal.locator('[data-site] input').click()
  await el('.t-select__list:visible').getByText('水头成品库',{exact:true}).waitFor()
  assert.equal(await el('.t-select__list:visible').getByText(source,{exact:true}).count(),0)
  await click('.t-select__list:visible','水头成品库')
  assert.match(await modal.locator('[data-address]').innerText(),/滨海石材园/)
  await click(dialog+' [data-place]','装点猫仓库')
  assert.equal(await modal.locator('[data-address]').count(),0)
  await chooseSite(target)
  await toast.waitFor({state:'hidden',timeout:6000})
  const remark='补足中心仓备货'
  await note.fill(remark)
  await fill(19)
  await checkTransferOverflow(19)
  assert.deepEqual(await dataRows('[data-site-total]'),['8','2','25'])
  await fill(3)
  assert.ok(await transferButton.isEnabled())
  assert.equal(await modal.locator('.t-form__item.t-is-error').count(),0)
  await confirmTransfer(3)
  const review=await transferConfirm.innerText()
  for (const text of [source,target,'福建石材厂','未购买',remark]) assert.ok(review.includes(text))
  await cancelTransferConfirmation()
  await checkTransferLayout()
  assert.equal(await input.inputValue(),'3')
  assert.equal(await note.inputValue(),remark)
  assert.equal(await modal.locator('[data-site] input').inputValue(),target)
  await confirmTransfer(3)
  await transferConfirm.getByRole('button',{name:'确认调拨',exact:true}).click()
  await transferConfirm.waitFor({state:'hidden'})
  assert.equal(await transferSuccess.innerText(),'调拨成功，调拨数量 3')
  await assertSums([35,5,30])
  await split([15,20])
  await checkCounts([1,2],[1,1],[1,2])
  await checkParts(target,[['已购买',8,2,6],['未购买 · 福建石材厂',3,0,3]])
  await checkParts(source,[['已购买',5,1,4],['未购买 · 福建石材厂',17,2,15]])
  assert.deepEqual(await dataRows('[data-site-total]'),['11','2','22'])
  await page.setViewportSize({width:1745,height:860})
  await detailShot('distribution-transfer')
  await checkSiteColumns()
  assert.deepEqual(await panel.locator('[data-card]').evaluateAll(cards=>cards.map(c=>c.querySelectorAll('.site-line').length)),[2,1,2])
  await page.setViewportSize({width:1184,height:860})
  await switchTo('orders')
  await checkOrders(5)
  assert.deepEqual(await dataRows('[data-order]'),heldOrders)
  await switchTo('history')
  await panel.getByPlaceholder('请选择变动类型').click()
  await click('.t-select__list:visible','调拨')
  await action('查询')
  assert.deepEqual(await dataRows('[data-type]'),['调拨','调拨'])
  assert.deepEqual(await dataRows('[data-delta]'),['-3','+3','-2','+2'])
  assert.deepEqual(await siteFlows(),[[25,22],[8,11],[27,25],[6,8]])
  assert.deepEqual(await dataRows('[data-direction]'),['调出','调入','调出','调入'])
  assert.deepEqual((await dataRows('[data-warehouse]')).slice(0,2),[source,target])
  assert.deepEqual(await dataRows('[data-purchase-status]'),['未购买','已购买'])
  assert.equal(await panel.locator('td[rowspan="2"] [data-purchase-flow]').count(),2)
  assert.deepEqual(await dataRows('[data-change-note]'),['备注：'+remark,'备注：中心仓补货'])
  await action('重置')
  await switchTo('locations')
  await panel.locator('[data-transfer="'+target+'"]').last().click()
  await click(dialog+' [data-place]','装点猫仓库')
  await modal.locator('[data-site] input').click()
  assert.equal(await el('.t-select__list:visible').getByText(target,{exact:true}).count(),0)
  await click('.t-select__list:visible','厦门周转仓')
  await click(dialog+' [data-place]','装点猫门店')
  await chooseSite('泉州旗舰店')
  await fill(3)
  await checkTransferLayout()
  assert.equal(await modal.locator('[data-site] input').inputValue(),'泉州旗舰店')
  assert.equal(await input.inputValue(),'3')
  await click(dialog,'取消')
  await modal.waitFor({state:'hidden'})
  // Wait for the previous form's warning to leave before validating a second form.
  await toast.waitFor({state:'hidden',timeout:6000})
  await showDetail('parts',partId)
  await panel.locator('[data-transfer="泉州旗舰店"]').click()
  await click(dialog+' [data-place]','供应商')
  await selectUnit('organisation','租户','悦居家居')
  await chooseSite('其他')
  await transferButton.click()
  await modal.getByText('请选择省市区',{exact:true}).waitFor()
  await modal.getByText('请输入详细地址',{exact:true}).waitFor()
  await toast.waitFor()
  assert.equal(await toast.count(),1)
  await modal.getByPlaceholder('请选择省市区').click()
  for(const name of ['福建省','福州市','鼓楼区']) await page.getByText(name,{exact:true}).last().click()
  await modal.getByPlaceholder('请输入详细地址').fill('光华路 12 号')
  await fill(2)
  await checkTransferLayout(true)
  await confirmTransfer(2)
  assert.match(await transferConfirm.innerText(),/鼓楼区.*光华路 12 号/)
  assert.equal(await transferConfirm.getByText('备注',{exact:true}).count(),0)
  await cancelTransferConfirmation()
  assert.equal(await modal.getByPlaceholder('请输入详细地址').inputValue(),'光华路 12 号')
  assert.equal(await modal.locator('[data-organisation] input').inputValue(),'悦居家居')
  assert.equal(await input.inputValue(),'2')
  await toast.waitFor({state:'hidden',timeout:6000})
  await dialogShot('transfer-manual')
  await page.setViewportSize({width:960,height:670})
  await settle()
  const primary=await transferButton.boundingBox()
  assert.ok(primary.y>0 && primary.y+primary.height<=670,'confirmation must remain accessible with a manual address')
  await confirmTransfer(2)
  await click('.zdm-admin-confirm-dialog:visible','确认调拨')
  await transferConfirm.waitFor({state:'hidden'})
  assert.equal(await transferSuccess.innerText(),'调拨成功，调拨数量 2')
  await assertSums([80,12,68])
  await split([30,50])
  await checkCounts([1,1],[0,0],[2,2])
  assert.deepEqual(await dataRows('[data-site-total]'),['28','50','2'])
  assert.ok((await dataRows('[data-address]')).at(-1).includes('光华路 12 号'))
  await page.setViewportSize({width:1745,height:860})
  assert.deepEqual(errors,[])
  console.log('OK: transfer selection, manual location, whole numbers, validation, cancellation, both balances, holds and filtered history')
}
async function checkIssueSource(site,composition,counts,operation='出库') {
  const modal=el(dialog)
  await modal.getByText(operation,{exact:true}).waitFor()
  assert.equal(await modal.locator('.source-choice,.select-source,.choose-source,.t-radio-group,.t-select').count(),0)
  assert.equal(await modal.locator('[data-site]').getAttribute('data-site'),site)
  for(const name of ['data-address','data-site-phone','data-site-contact']){
    assert.equal(await modal.locator('['+name+']').innerText(),
      await panel.locator('[data-card="'+site+'"] ['+name+']').innerText())
  }
  const stock=modal.locator(operation==='盘点'?'[data-stocktake-source]':'[data-issue-source]')
  assert.equal((await stock.locator('[data-purchase]').innerText()).trim().replace(/\s+/g,' '),composition)
  assert.deepEqual(await stock.locator('.issue-counts > span').allInnerTexts(),
    ['总库存 '+counts[0],'锁定库存 '+counts[1],'可售库存 '+counts[2]])
  if(operation==='出库') assert.equal(await modal.locator('#issue-limit').innerText(),'/'+counts[2]+'（可出库数）')
  else assert.equal(await modal.locator('#issue-limit').count(),0)
  assert.deepEqual(await modal.locator('.t-dialog__footer button').allInnerTexts(),['取消','确认'+operation])
}
async function reviewLocationReceipt(){
  await page.setViewportSize({width:1745,height:860})
  await ready()
  await openDetail()
  await settle()
  await checkSiteColumns()
  const modal=el('.receipt-dialog:visible')
  const home='装点猫中心仓', factory='福建石材厂仓库'
  async function checkLocation(name){
    const place=modal.locator('[data-receipt-location]')
    await place.waitFor()
    assert.equal(await place.locator('[data-site]').getAttribute('data-site'),name)
    assert.equal(await modal.locator('[data-place],[data-organisation],[data-site] input,[data-region],.t-form-item__site').count(),0)
    for(const field of ['data-address','data-site-contact','data-site-phone']){
      assert.equal(await place.locator('['+field+']').innerText(),
        await panel.locator('[data-card="'+name+'"] ['+field+']').innerText())
    }
  }
  await panel.locator('[data-inbound="'+home+'"]').click()
  await checkLocation(home)
  assert.equal(await modal.locator('[data-purchase] input:checked').inputValue(),'已购买')
  assert.equal(await modal.locator('[data-provider]').count(),0)
  await click(dialog,'确认保存')
  await modal.getByText('请输入入库数量',{exact:true}).waitFor()
  await fill(3)
  await modal.locator('textarea').fill('中心仓补货')
  await modal.locator('.receipt-product').click()
  await dialogShot('receipt-location')
  await submit()
  await assertSums([38,5,33])
  assert.deepEqual(await dataRows('[data-site-total]'),['11','2','25'])
  await switchTo('history')
  assert.equal((await dataRows('[data-type]'))[0],'入库')
  assert.equal((await dataRows('[data-warehouse]'))[0],home)
  assert.equal((await dataRows('[data-delta]'))[0],'+3')
  assert.deepEqual((await siteFlows())[0],[8,11])
  await switchTo('locations')
  const supplier=panel.locator('[data-inbound="'+factory+'"]').last()
  await supplier.click()
  await checkLocation(factory)
  assert.equal(await modal.locator('[data-purchase] input:checked').inputValue(),'未购买')
  assert.match(await modal.locator('[data-provider] input').inputValue(),/福建石材厂/)
  await fill(2)
  await modal.locator('.receipt-product').click()
  await dialogShot('receipt-location-supplier')
  await submit()
  await assertSums([40,5,35])
  await checkParts(factory,[['已购买',5,1,4],['未购买 · 福建石材厂',22,2,20]])
  await supplier.click()
  await selectUnit('provider','租户','森木家具')
  await checkLocation(factory)
  await fill(1)
  await submit()
  await assertSums([41,5,36])
  assert.deepEqual(await dataRows('[data-site-total]'),['11','2','28'])
  await switchTo('history')
  assert.deepEqual((await siteFlows()).slice(0,3),[[27,28],[25,27],[8,11]])
  assert.deepEqual((await dataRows('[data-warehouse]')).slice(0,3),[factory,factory,home])
  assert.deepEqual((await dataRows('[data-purchase-status]')).slice(0,3),['未购买','未购买','已购买'])
  await switchTo('locations')
  await supplier.click()
  await modal.locator('[data-purchase]').getByText('已购买',{exact:true}).click()
  await checkLocation(factory)
  await fill(5)
  await dismissOverlay(modal)
  await assertSums([41,5,36])
  await showDetail('finished','299655204765')
  await assertSums([8,8,0])
  await panel.locator('[data-inbound]').first().click()
  await fill(1)
  await submit()
  await assertSums([9,8,1])
  await page.setViewportSize({width:639,height:860})
  await showDetail('parts',partId)
  await panel.locator('[data-inbound="泉州旗舰店"]').click()
  await checkLocation('泉州旗舰店')
  await fill(1)
  await submit()
  await assertSums([81,12,69])
  await page.reload()
  assert.deepEqual(errors,[])
  console.log('OK: receipt at an existing location, default and editable purchase and provider, location totals, full holds, narrow parts and cancellation')
}
async function reviewStocktake(){
  await page.setViewportSize({width:1745,height:860})
  await ready()
  await openDetail()
  await settle()
  await checkSiteColumns()
  await checkSiteHover()
  const modal=el(dialog)
  const input=modal.getByPlaceholder('请输入实盘数量')
  const difference=modal.locator('#count-difference')
  const button=modal.getByRole('button',{name:'确认盘点'})
  await panel.locator('[data-stocktake="装点猫中心仓"]').click()
  await checkIssueSource('装点猫中心仓','已购买',[8,2,6],'盘点')
  assert.equal(await input.getAttribute('inputmode'),'numeric')
  assert.equal(await input.getAttribute('aria-describedby'),'count-difference')
  assert.equal(await difference.innerText(),'含锁定库存')
  for(const invalid of ['01','-3','1.5','1e2','abc',' 3 ']){
    await input.fill(invalid)
    assert.equal(await input.inputValue(),'',invalid)
  }
  await input.fill('1')
  await modal.getByText('实盘数量不能小于锁定库存',{exact:true}).waitFor()
  assert.ok(await button.isDisabled())
  await input.fill('8')
  assert.equal(await difference.innerText(),'账实相符')
  assert.ok(await button.isEnabled())
  await checkStockNote(modal)
  await dismissOverlay(modal)
  await assertSums([35,5,30])
  await panel.locator('[data-stocktake="装点猫中心仓"]').click()
  assert.equal(await input.inputValue(),'')
  await input.fill('10')
  assert.equal(await difference.innerText(),'盘盈 2')
  await modal.locator('textarea').fill('复核货架，发现 2 张餐桌尚未登记')
  await modal.locator('.issue-product').click()
  await dialogShot('stocktake')
  await submit('确认盘点')
  await assertSums([37,5,32])
  await switchTo('history')
  assert.equal((await dataRows('[data-type]'))[0],'盘点')
  assert.equal((await dataRows('[data-delta]'))[0],'+2')
  assert.deepEqual((await siteFlows())[0],[8,10])
  assert.equal((await dataRows('[data-change-note]'))[0],'备注：复核货架，发现 2 张餐桌尚未登记')
  await detailShot('stocktake-history')
  await switchTo('locations')
  await panel.locator('[data-stocktake="福建石材厂仓库"]').last().click()
  await checkIssueSource('福建石材厂仓库','未购买 · 福建石材厂',[20,2,18],'盘点')
  await input.fill('18')
  assert.equal(await difference.innerText(),'盘亏 2')
  await modal.locator('.issue-product').click()
  await dialogShot('stocktake-supplier')
  await submit('确认盘点')
  await checkParts('福建石材厂仓库',[['已购买',5,1,4],['未购买 · 福建石材厂',18,2,16]])
  await assertSums([35,5,30])
  await switchTo('history')
  await filterMovement('盘点')
  assert.deepEqual(await dataRows('[data-type]'),Array(4).fill('盘点'))
  assert.deepEqual(await dataRows('[data-delta]'),['-2','+2','-2','+2'])
  assert.deepEqual(await siteFlows(),[[25,23],[8,10],[8,6],[6,8]])
  assert.deepEqual((await dataRows('[data-purchase-status]')).slice(0,2),['未购买','已购买'])
  await detailShot('stocktake-filter')
  await switchTo('locations')
  await page.setViewportSize({width:639,height:860})
  await settle()
  await checkSiteColumns()
  await panel.locator('[data-stocktake="泉州旗舰店"]').click()
  await input.fill('2')
  await submit('确认盘点')
  await assertSums([35,5,30])
  await switchTo('history')
  assert.equal((await dataRows('[data-type]'))[0],'盘点')
  assert.equal((await dataRows('[data-delta]'))[0],'0')
  assert.deepEqual((await siteFlows())[0],[2,2])
  await switchTo('locations')
  await panel.locator('[data-stocktake="泉州旗舰店"]').click()
  await input.fill('0')
  assert.equal(await difference.innerText(),'盘亏 2')
  await submit('确认盘点')
  await assertSums([33,5,28])
  await showDetail('finished','299655204765')
  await assertSums([8,8,0])
  await panel.locator('[data-stocktake]').first().click()
  await input.fill('0')
  assert.ok(await button.isDisabled())
  await dismissOverlay(modal)
  await assertSums([8,8,0])
  await page.reload()
  assert.deepEqual(errors,[])
  console.log('OK: stocktake action, hover, locked stock, surplus, shortage, zero, matching count and location totals in filtered history')
}
async function reviewIssue(){
  await page.setViewportSize({width:1745,height:860})
  await ready()
  await openDetail()
  const modal=el(dialog)
  await panel.locator('[data-issue="装点猫中心仓"]').click()
  await checkIssueSource('装点猫中心仓','已购买',[8,2,6])
  await fill(1)
  assert.equal(await modal.locator('.stock-effect,[data-preview]').count(),0)
  await dialogShot('issue-location')
  await fill('')
  const productLayout=await modal.evaluate(root=>{
    const text=root.querySelector('.sku-spec-id'),suffix=root.querySelector('#issue-limit')
    const icon=text.querySelector('button').getBoundingClientRect(), id=text.getBoundingClientRect()
    const field=suffix.closest('.t-input').querySelector('input')
    const secondary=getComputedStyle(root.querySelector('.address-line'))
    const secondaryFont=[secondary.fontSize,secondary.color]
    const fonts=[text,text.parentElement,suffix].map(n=>[getComputedStyle(n).fontSize,getComputedStyle(n).color])
    return {center:Math.abs(icon.top+icon.height/2-id.top-id.height/2),secondaryFont,fonts,
      gap:suffix.getBoundingClientRect().left-field.getBoundingClientRect().right,
      editable:suffix.isContentEditable,describedBy:field.getAttribute('aria-describedby')}
  })
  assert.ok(productLayout.center<1 && productLayout.gap>=-1 && !productLayout.editable,JSON.stringify(productLayout))
  assert.deepEqual(productLayout.fonts,Array(3).fill(productLayout.secondaryFont))
  assert.equal(productLayout.describedBy,'issue-limit')
  assert.equal(await modal.getByRole('textbox',{name:'出库数量'}).getAttribute('inputmode'),'numeric')
  await modal.getByRole('button',{name:'复制规格 ID '+firstId}).click()
  assert.equal(await copied(),firstId)
  const input=modal.getByPlaceholder('请输入出库数量')
  for (const invalid of ['0','01','-3','0.5','1.5','1e2','abc',' 3 ']){
    await input.fill(invalid)
    assert.equal(await input.inputValue(),'',invalid)
  }
  await input.pressSequentially('10')
  assert.equal(await input.inputValue(),'10')
  await modal.locator('.t-form-item__quantity').getByText('超过可出库数量',{exact:true}).waitFor()
  assert.ok(await modal.getByRole('button',{name:'确认出库'}).isDisabled())
  await input.fill('6')
  await input.fill('6.5')
  assert.equal(await input.inputValue(),'6')
  assert.equal(await modal.locator('.stock-effect,[data-preview],.t-form-item__quantity.t-is-error').count(),0)
  await checkStockNote(modal)
  await click(dialog,'取消')
  await modal.waitFor({state:'hidden'})
  await assertSums([35,5,30])
  await panel.locator('[data-issue="泉州旗舰店"]').click()
  await checkIssueSource('泉州旗舰店','已购买',[2,0,2])
  await fill(3)
  await modal.locator('.t-form-item__quantity').getByText('超过可出库数量',{exact:true}).waitFor()
  assert.ok(await modal.getByRole('button',{name:'确认出库'}).isDisabled())
  await dialogShot('issue-invalid')
  await click(dialog,'取消')
  await modal.waitFor({state:'hidden'})
  await panel.locator('[data-issue="福建石材厂仓库"]').last().click()
  await checkIssueSource('福建石材厂仓库','未购买 · 福建石材厂',[20,2,18])
  await dialogShot('issue-supplier')
  await fill(1)
  await submit('确认出库')
  await checkParts('福建石材厂仓库',[['已购买',5,1,4],['未购买 · 福建石材厂',19,2,17]])
  await assertSums([34,5,29])
  assert.deepEqual(errors,[])
  console.log('OK: fixed issue location, purchase balance, secondary ID and copy, positive integer and limit, 200-character note, cancellation and issue')
}
async function reviewDistribution(){
  const sums=[[35,5,30],[8,2,6],[2,0,2],[25,3,22]]
  await page.setViewportSize({width:1425,height:860})
  await showDetail('finished',firstId)
  await page.reload()
  await details.locator('[data-back-to-list]').hover()
  await page.getByText('返回列表',{exact:true}).waitFor()
  await backToList()
  await el('[data-detail="'+firstId+'"]').waitFor()
  assert.equal(page.url(),url+'#finished')
  await openDetail()
  await settle()
  await checkView('locations')
  await page.setViewportSize({width:1184,height:860})
  await settle()
  await checkView('locations')
  await detailShot('distribution-summary')
  await filterDispatch('福建石材厂仓库')
  await panel.getByPlaceholder('请输入订单号').fill(await panel.locator('[data-order]').last().getAttribute('data-order'))
  await action('查询')
  await checkOrders(2)
  assert.deepEqual(await dataRows('[data-purchase-status]'),['未购买'])
  await action('重置')
  await switchTo('locations')
  await chooseScope('供应商')
  await checkDistribution(scopeNames,sums)
  await checkCounts([1,1],[1,1],[1,2])
  await checkParts('福建石材厂仓库',[['已购买',5,1,4],['未购买 · 福建石材厂',20,2,18]])
  assert.deepEqual(await dataRows('[data-site-total]'),['25'])
  assert.match(await panel.locator('[data-address]').innerText(),/南安市/)
  await detailShot('distribution-supplier')
  const convert=panel.locator('[data-convert="福建石材厂仓库"]')
  for (const [link,state,goal] of [[convert.first(),'已购买','非装点猫自有'],[convert.last(),'未购买','装点猫自有']]) {
    await link.click()
    const modal=el(dialog)
    await modal.getByText('购买变更',{exact:true}).waitFor()
    assert.equal(await modal.locator('[data-site]').getAttribute('data-site'),'福建石材厂仓库')
    assert.equal(await modal.locator('.source-choice,.select-source,.choose-source').count(),0)
    assert.equal(await modal.locator('[data-conversion-source] [data-purchase-status]').innerText(),state)
    assert.equal(await modal.locator('[data-target]').innerText(),goal)
    if (state==='未购买') {
      await fill(2)
      await preview([[20,18],[5,7]])
      await dialogShot('purchase-change')
    }
    await click(dialog,'取消')
    await modal.waitFor({state:'hidden'})
  }
  await panel.locator('[data-issue="福建石材厂仓库"]').last().click()
  await checkIssueSource('福建石材厂仓库','未购买 · 福建石材厂',[20,2,18])
  await click(dialog,'取消')
  await el(dialog).waitFor({state:'hidden'})
  await assertSums([35,5,30])
  await checkTransfer('福建石材厂仓库','装点猫中心仓','已购买',4,4)
  await checkTransfer('福建石材厂仓库','装点猫中心仓','未购买 · 福建石材厂',18,3)
  await checkScope('供应商')
  await assertSums([35,5,30])
  await filterDispatch('福建石材厂仓库')
  await checkOrders(3)
  await switchTo('locations')
  await checkScope('供应商')
  assert.deepEqual(await dataRows('[data-site-total]'),['25'])
  await switchTo('history')
  await filterMovement('入库')
  await panel.getByText(/共\s*14\s*条数据/).waitFor()
  assert.equal(await panel.locator('.t-form-item__warehouse,.t-form-item__stockType,.t-form-item__provider').count(),0)
  await switchTo('locations')
  await chooseScope('装点猫门店')
  assert.deepEqual(await dataRows('[data-site-total]'),['2'])
  assert.deepEqual(await dataRows('[data-site-locked]'),['0'])
  await chooseScope('装点猫仓库')
  assert.deepEqual(await dataRows('[data-site-total]'),['8'])
  await chooseScope('总体汇总')
  await checkView('locations')
  await showDetail('parts',partId)
  await checkScope('总体汇总')
  await checkDistribution(scopeNames,[[80,12,68],[28,4,24],[2,0,2],[50,8,42]])
  await checkCounts([1,1],[1,1],[1,1])
  await checkSiteColumns()
  assert.deepEqual(await dataRows('[data-site-contact]'),['许志鹏','苏雅婷','李明哲'])
  await checkSiteHover()
  await detailShot('distribution-parts')
  await checkTransfer('泉州旗舰店','装点猫中心仓','已购买',2,1)
  await assertSums([80,12,68])
  await chooseScope('装点猫门店')
  assert.deepEqual(await dataRows('[data-site-total]'),['2'])
  await showDetail('parts','299660235178')
  await checkScope('总体汇总')
  await checkDistribution([],[[0,0,0]])
  await checkCounts([0,0],[0,0],[0,0])
  await chooseScope('装点猫仓库')
  await panel.getByText('装点猫仓库暂无库存').waitFor()
  await page.setViewportSize({width:960,height:800})
  await showDetail('finished',firstId)
  await checkView('locations')
  assert.ok(await panel.locator('[data-site-info]').evaluateAll(nodes=>nodes.every(node=>
    node.querySelector('[data-site-contact]').getBoundingClientRect().top>=node.querySelector('[data-address]').getBoundingClientRect().bottom)),
    'move contacts below the address on narrow screens')
  await detailShot('distribution-narrow')
  await panel.locator('[data-issue="泉州旗舰店"]').click()
  await checkIssueSource('泉州旗舰店','已购买',[2,0,2])
  await click(dialog,'取消')
  await el(dialog).waitFor({state:'hidden'})
  for (const row of await panel.locator('[data-part-of]').all()){
    const bounds=await row.boundingBox()
    assert.ok(bounds.x>=0 && bounds.x+bounds.width<=960 && bounds.y>=0 && bounds.y+bounds.height<=800)
  }
  await page.setViewportSize({width:1745,height:860})
  // Only the purchased balance becomes fully locked; the supplier balance stays transferable.
  const issues=panel.locator('[data-issue="福建石材厂仓库"]')
  await issues.first().click()
  await checkIssueSource('福建石材厂仓库','已购买',[5,1,4])
  await fill(4)
  await submit('确认出库')
  await checkParts('福建石材厂仓库',[['已购买',1,1,0],['未购买 · 福建石材厂',20,2,18]])
  await checkSiteColumns()
  const twins=panel.locator('[data-transfer="福建石材厂仓库"]')
  assert.deepEqual(await twins.evaluateAll(nodes=>nodes.map(n=>n.ariaDisabled)),['true','false'])
  assert.deepEqual(await issues.evaluateAll(nodes=>nodes.map(n=>n.ariaDisabled)),['true','false'])
  assert.deepEqual(await convert.evaluateAll(nodes=>nodes.map(n=>n.ariaDisabled)),['true','false'])
  await convert.first().click()
  assert.equal(await el(dialog).count(),0)
  await issues.first().click()
  assert.equal(await el(dialog).count(),0)
  await twins.first().click()
  assert.equal(await el('.transfer-preview:visible').count(),0)
  await checkTransfer('福建石材厂仓库','装点猫中心仓','未购买 · 福建石材厂',18,3)
  await convert.last().click()
  await fill(2)
  await preview([[20,18],[1,3]])
  await submit()
  await assertSums([31,5,26])
  await checkParts('福建石材厂仓库',[['已购买',3,1,2],['未购买 · 福建石材厂',18,2,16]])
  await switchTo('history')
  await filterMovement('购买变更')
  assert.equal((await dataRows('[data-type]'))[0],'购买变更')
  const changed=panel.locator('tbody tr').first()
  assert.deepEqual(await changed.locator('[data-purchase-status]').allInnerTexts(),['未购买','已购买'])
  assert.equal(await changed.locator('[data-delta]').innerText(),'2')
  assert.deepEqual((await siteFlows())[0],[21,21])
  assert.deepEqual(errors,[])
  console.log('OK: cards, site totals, locked stock, hover, transfer, issue and purchase change per balance, tab filters')
}

async function reviewGroupPages(){
  // Count locations rather than balances. Six supplier locations span two pages.
  for(const [kind,name,site] of [
    ['租户','森木家具','南安成品仓'],['租户','悦居家居','晋江万达店'],['租户','南安石业','水头一号仓'],
    ['租户','南安石业','石井加工厂'],
  ]){
    await detailAction('入库')
    await beginReceipt('已购买')
    await click('[data-place]','供应商')
    await selectUnit('organisation',kind,name)
    await chooseSite(site)
    await fill(1)
    await submit()
  }
  const checkTotals=async()=>{
    await checkDistribution(scopeNames,[[43,5,38],[8,2,6],[2,0,2],[33,3,30]])
    await checkCounts([1,1],[1,1],[6,7])
  }
  await checkTotals()
  await assertSums([43,5,38])
  await checkScope('总体汇总')
  assert.deepEqual(await dataRows('[data-site-total]'),['8','2','25','4','1'])
  await panel.locator('[data-group-page="总体汇总"]').getByText('2',{exact:true}).click()
  assert.deepEqual(await dataRows('[data-site-total]'),['1','1','1'])
  await chooseScope('供应商')
  assert.deepEqual(await dataRows('[data-site-total]'),['25','4','1','1','1'])
  const pager=panel.locator('[data-group-page="供应商"]')
  await pager.getByText('2',{exact:true}).click()
  await checkTotals()
  assert.deepEqual(await dataRows('[data-site-total]'),['1'])
  assert.match(await panel.innerText(),/大板供应商/)
  await switchTo('history')
  await switchTo('locations')
  assert.deepEqual(await dataRows('[data-site-total]'),['1'])
  await pager.locator('.t-pagination__select').click()
  await el('.t-select__list:visible').getByText(/^10\s*条/).click()
  await checkTotals()
  assert.equal(await panel.locator('[data-site]').count(),6)
  await checkSiteColumns()
  for(const type of ['城市合伙人门店','成品现货供应商','大板供应商']) assert.ok((await panel.innerText()).includes(type))
  await detailShot('distribution-mixed')
  await chooseScope('总体汇总')
  assert.deepEqual(await dataRows('[data-site-total]'),['1','1','1'])
  console.log('OK: distinct companies, all tenant types, supplier paging and subtotals across pages')
}

async function reviewReceipts(){
  await page.setViewportSize({width:1745,height:860})
  await showDetail('finished',firstId)
  await detailAction('入库')
  await beginReceipt('未购买')
  await selectUnit('provider','租户','森木家具')
  await click('[data-place]','供应商')
  assert.equal(await el('[data-organisation] input').inputValue(),'森木家具')
  await selectUnit('organisation','供应商','泉州五金厂')
  await chooseSite('洛江配件库')
  await fill(4)
  await el('.receipt-product').click()
  await dialogShot('receipt-separate')
  await submit()
  await assertSums([39,5,34])
  await split([15,24])
  await checkDistribution(['装点猫仓库','装点猫门店','供应商'],[[39,5,34],[8,2,6],[2,0,2],[29,3,26]])
  await checkCounts([1,1],[1,1],[2,3])
  const place=panel.locator('[data-card="泉州五金厂 · 洛江配件库"] .site-line')
  assert.match(await place.locator('[data-part-of="泉州五金厂 · 洛江配件库"]').innerText(),/森木家具/)
  const storage=panel.locator('[data-site-info="泉州五金厂 · 洛江配件库"]')
  assert.match(await storage.locator('[data-address]').innerText(),/洛江区双阳街道明辉工业园/)
  assert.equal(await storage.locator('[data-site-contact]').innerText(),'王志强')
  await switchTo('history')
  await panel.locator('.t-date-range-picker').click()
  await page.getByText('今天',{exact:true}).click()
  await filterMovement('入库')
  assert.deepEqual(await dataRows('[data-delta]'),['+4'])
  assert.deepEqual(await dataRows('[data-purchase-status]'),['未购买'])
  assert.match(await panel.locator('tbody tr').first().innerText(),/泉州五金厂 · 洛江配件库/)
  assert.match(await panel.locator('tbody tr').first().innerText(),/供货方 · 森木家具/)
  await switchTo('orders')
  await checkOrders(5)
  await switchTo('locations')
  await reviewGroupPages()

  // Two providers using one physical site still contribute to just one location.
  await detailAction('入库')
  await beginReceipt('未购买')
  await selectUnit('provider','供应商','泉州五金厂')
  await click('[data-place]','供应商')
  await chooseSite('洛江配件库')
  await fill(2)
  await submit()
  await assertSums([45,5,40])
  assert.deepEqual(await dataRows('[data-site-total]'),['8','2','25','6','1'])
  await checkCounts([1,1],[1,1],[6,8])
  await checkParts('泉州五金厂 · 洛江配件库',[
    ['未购买 · 森木家具（成品现货供应商）',4,0,4],['未购买 · 泉州五金厂',2,0,2],
  ])
  assert.equal(await storage.locator('[data-site-phone]').innerText(),'100 0004 1294')
  await checkSiteHover('泉州五金厂 · 洛江配件库')
  await detailShot('distribution-composition')
  await checkTransfer('泉州五金厂 · 洛江配件库','装点猫中心仓','未购买 · 森木家具（成品现货供应商）',4,3)
  await checkTransfer('泉州五金厂 · 洛江配件库','装点猫中心仓','未购买 · 泉州五金厂',2,2)

  await showDetail('parts','299660235178')
  await assertSums([0,0,0])
  const longStreet='光华路 20 号悦居家居物流园北区 3 号楼 1 层东侧收货区 6 号库'
  for (const [address,amount] of [['光华路 12 号',2],['光华路 12 号',3],[longStreet,1]]) {
    await detailAction('入库')
    await beginReceipt('已购买')
    await click('[data-place]','供应商')
    await selectUnit('organisation','租户','悦居家居')
    await chooseSite('其他')
    await el(dialog+' input[placeholder="请选择省市区"]').click()
    for(const name of ['福建省','福州市','鼓楼区']) await page.getByText(name,{exact:true}).last().click()
    await el(dialog+' input[placeholder="请输入详细地址"]').fill(address)
    await fill(amount)
    assert.match(await el(dialog+' .receipt-total').innerText(),/对$/)
    if(amount===2) await dialogShot('parts-receipt')
    await submit()
  }
  await assertSums([6,0,6])
  await split([6,0])
  await checkDistribution(['供应商'],[[6,0,6],[6,0,6]])
  await checkCounts([0,0],[0,0],[2,2])
  assert.match(await panel.locator('[data-summary]').getAttribute('title'),/^2 处存放地/)
  assert.deepEqual(await dataRows('[data-site-total]'),['5','1'])
  await checkSiteColumns()
  const addresses=await dataRows('[data-address]')
  assert.ok(addresses[0].endsWith('光华路 12 号') && addresses[1].endsWith(longStreet))
  assert.ok(await panel.locator('[data-address]').last().evaluate(node=>
    node.clientHeight>parseFloat(getComputedStyle(node).lineHeight)), 'long receipt address must wrap')
  assert.deepEqual(await dataRows('[data-site-contact]'),['-','-'])
  assert.deepEqual(await dataRows('[data-site-phone]'),['-','-'])
  await checkSiteHover()
  await detailShot('detail-address')
  await detailAction('购买变更')
  await source(0)
  await selectPartner('泉州五金厂')
  await fill(2)
  await submit()
  await split([4,2])
  await detailAction('出库')
  await source(1)
  await fill(2)
  await submit('确认出库')
  await assertSums([4,0,4])
  await switchTo('history')
  assert.deepEqual(await dataRows('[data-type]'),['出库','购买变更','入库','入库','入库'])
  assert.deepEqual(errors,[])
  console.log('OK: both detail receipts, separate supplier and location, addresses, repeat receipts, holds, movement and issue')
}

try {
  const narrowOnly=process.argv.includes('--narrow')
  const transfersOnly=process.argv.includes('--transfers')
  const detailsOnly=process.argv.includes('--details')
  const operationsOnly=process.argv.includes('--operations')
  const issueOnly=process.argv.includes('--issue')
  const stocktakeOnly=process.argv.includes('--stocktake')
  const inboundOnly=process.argv.includes('--inbound')
  const full=!narrowOnly&&!detailsOnly&&!operationsOnly&&!transfersOnly&&!issueOnly&&!stocktakeOnly&&!inboundOnly
  if(full) await reviewLists()
  if(full||inboundOnly) await reviewLocationReceipt()
  if(full||stocktakeOnly) await reviewStocktake()
  if(full||issueOnly) await reviewIssue()
  if(full||detailsOnly||narrowOnly) await reviewNarrowDetail()
  if(full||detailsOnly) {
    await reviewDetails()
    await reviewDistribution()
  }
  if(full||operationsOnly) {
    await reviewOperations()
    await reviewReceipts()
  }
  if(full||transfersOnly) {
    await reviewInventoryOverlays()
    await reviewTransferFlow()
  }
  if(full) {
    const report={layout:'01',entry:'index.html',browser:browser.version(),viewport:[1745,860],otherViewports:sizes,
      detailViewports:[[1745,860],[1425,860],[1366,800],[1280,800],[1184,860],[960,800],[944,860],[943,860],[768,860],[639,860]],dpr:1,shotSizes,locale:'zh-CN',shots}
    await writeFile(new URL('list-render.json',dir),JSON.stringify(report,null,2)+'\n')
  }
} finally {await browser.close()}
