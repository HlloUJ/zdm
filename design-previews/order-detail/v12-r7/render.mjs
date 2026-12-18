import assert from 'node:assert/strict'
import {chromium} from 'playwright'
import {fileURLToPath} from 'node:url'
const base=new URL('review/',import.meta.url)
const browser=await chromium.launch()
try{
 const page=await browser.newPage({viewport:{width:1505,height:860},deviceScaleFactor:1,locale:'zh-CN'})
 const errors=[]
 page.on('pageerror',e=>{console.error(e.message);errors.push(e.message)})
 page.setDefaultTimeout(3600)
 const get=s=>page.locator(s)
 const click=async s=>get(s).first().click()
 const stable=async()=>{await page.evaluate(async()=>{await document.fonts.ready;await Promise.all([...document.images].map(img=>img.decode()))});await page.waitForTimeout(130)}
 const shot=async(name,keep=false)=>{
  if(!keep) await page.mouse.move(4,4)
  await stable()
  const issues=await page.locator('.order').evaluate(root=>[root,...root.querySelectorAll('*')].filter(el=>el.getClientRects().length && [...el.childNodes].some(n=>n.nodeType===3&&n.textContent.trim()) && getComputedStyle(el).fontSize!=='12px').map(e=>[e.tagName,e.className,getComputedStyle(e).fontSize,e.innerText.slice(0,14)]))
  assert.deepEqual(issues,[])
  await page.screenshot({path:fileURLToPath(new URL(name+'.png',base)),animations:'disabled',fullPage:true})
 }
 const selected=async i=>{
  const shipped = await get('.product .shipped').evaluateAll(nodes => nodes.map(el => {
   const count = el.querySelector('.sent-count')
   return {
    text: el.textContent, sent: count.textContent,
    sentBackground: getComputedStyle(count).backgroundColor,
    sentWeight: getComputedStyle(count).fontWeight, totalWeight: getComputedStyle(el).fontWeight,
    sentPadding: getComputedStyle(count).paddingInline,
    sentColor: getComputedStyle(count).color, totalColor: getComputedStyle(el).color,
    rowColor: getComputedStyle(el.closest('.product')).color
   }
  }))
  for (const progress of shipped) {
   assert.equal(progress.sent,progress.text.split(' / ')[0])
   assert.equal(progress.totalColor,progress.rowColor)
   assert.notEqual(progress.sentColor,progress.rowColor)
   assert.equal(progress.sentColor,'rgb(0, 82, 217)')
   assert.equal(progress.sentBackground,'rgba(0, 0, 0, 0)')
   assert.equal(progress.totalWeight,'400')
   assert.ok(Number(progress.sentWeight) > Number(progress.totalWeight))
   assert.equal(progress.sentPadding,'0px')
  }
  assert.equal(await get('.product[aria-selected=true]').count(),1)
  assert.equal(await get('.product').nth(i).getAttribute('aria-selected'),'true')
  assert.equal(await get('.product').nth(i).locator('.name .clipped').getAttribute('aria-label'), await get('.description h3 .clipped').getAttribute('aria-label'))
  assert.doesNotMatch(await get('.detail').innerText(),/商品进展|查看进展/)
  assert.equal(await get('.sends,.batch,.dispatch').count(),0)
  assert.doesNotMatch(await get('.detail').innerText(),/发货信息|发货单号|发货时间|发货记录/)
 }
 const layout=async width=>{
  await stable()
  const data=await page.evaluate(()=>{
   const box=s=>document.querySelector(s).getBoundingClientRect()
   const overflow=[...document.querySelectorAll('.columns,.panel,.line,.hero,.totals,.funds,.title,.dispatch,.order,.case-history,.description')].filter(el=>el.scrollWidth>el.clientWidth+2).map(el=>el.className)
   return [box('.catalog').width,box('.detail').width,overflow,getComputedStyle(document.querySelector('.line.labels')).backgroundColor]
  })
  console.log(width,...data)
  assert.ok(await page.evaluate(() => {
   const panels = document.querySelectorAll('.columns > .panel')
   return [...panels].every(el=>el.getBoundingClientRect().bottom<=innerHeight-23)
     && document.documentElement.scrollHeight<=innerHeight
  }))
  assert.ok(Math.abs(data[0] - data[1] * 2/3) < 1)
  const header = get('.catalog .line.labels')
  if (await header.locator('span').count() === 4) {
   const compact = await header.evaluate(el => {
    const css = getComputedStyle(el)
    const widths = css.gridTemplateColumns.split(' ').map(parseFloat)
    return parseFloat(css.columnGap) < 14 && widths[3] <= 40 && widths[0] > el.clientWidth * .45
   })
   assert.ok(compact)
  }
  const productTags = get('.description .product-tags')
  if (await productTags.count()) {
   const detailTags = await productTags.boundingBox()
   const spec = await get('.detail-spec').boundingBox()
   assert.ok(detailTags.y >= spec.y + spec.height && Math.abs(detailTags.x - spec.x) < 1)
  }
  assert.deepEqual(data[2],[])
  assert.equal(await get('.shipping,.shipment-log,.collapse,.facts button,.catalog .title button').count(),0)
  assert.doesNotMatch(await get('.order').innerText(),/查看物流|登记收款|安排发货|收起基本信息|订单记录/)
  assert.match(await get('.bar').innerText(),/更多操作/)
  assert.equal(await get('.facts .info-block').count(),2)
  assert.equal(await get('.funds b').count(),3)
  const offsets = await get('.bar').evaluate(bar=>{
   const center=el=>{const r=el.getBoundingClientRect(); return r.y+r.height/2}
   return [...bar.querySelectorAll('button,h1,.t-tag,.t-button__text,.t-icon')].map(el=>[el.textContent, center(el)-center(bar)])
  })
  assert.ok(offsets.every(([,dy])=>Math.abs(dy)<=1),JSON.stringify(offsets))
  const separators=await get('.catalog .product + .product, .case-row + .case-row, .logistics-row + .logistics-row').evaluateAll(rows =>
    rows.every(row=>getComputedStyle(row).borderTopStyle==='dashed' && getComputedStyle(row).boxShadow==='none'))
  assert.ok(separators)
  assert.ok(await get('.labels').evaluateAll(rows=>rows.every(row=>getComputedStyle(row).borderBottomStyle==='solid')))
  const isService = await get('#line-5[aria-selected=true]').count()===1
  assert.equal(await get('.case-history').count(),isService ? 0 : 1)
  if(!isService){
   assert.doesNotMatch(await get('.case-history').innerText(),/已退/)
   const tabs=await get('.case-history .t-tabs__nav').evaluate(nav=>{
    const track=nav.querySelector('.t-tabs__nav-container')
    const active=getComputedStyle(nav.querySelector('.t-is-active .case-label'))
    return {
     rule:getComputedStyle(track,'::after').content,
     indicator:!!nav.querySelector('.t-tabs__bar')?.getClientRects().length,
     borders:[...nav.querySelectorAll('.t-tabs__operations')].some(el=>getComputedStyle(el).borderBottomWidth!=='0px'),
     activeBlue:active.color==='rgb(0, 82, 217)',
     normal:[...nav.querySelectorAll('.case-label')].every(el=>getComputedStyle(el).fontWeight==='400' && getComputedStyle(el).textShadow==='none')
    }
   })
   assert.deepEqual(tabs,{rule:'none',indicator:false,borders:false,activeBlue:true,normal:true})
   const content = get('.case-history .case-line.labels:visible, .case-history .custom-record:visible').first()
   const x = (await get('.case-label').first().boundingBox()).x
   assert.ok(Math.abs(x - (await get('.photo img').boundingBox()).x)<0.5)
   if(await content.count()){
    assert.equal(await content.evaluate(el=>getComputedStyle(el).paddingTop),'4px')
    assert.ok(Math.abs(x - (await content.boundingBox()).x)<0.5)
    assert.equal(await get('.case-history .t-empty:visible').count(),0)
   } else {
    assert.equal(await get('.case-history .t-empty__image:visible').count(),1)
   }
  }
  if (await get('.case-meta span').count()) {
   const label=await get('.case-label').first().boundingBox()
   const meta=await get('.case-meta span').first().boundingBox()
   assert.ok(Math.abs(label.y+label.height/2-meta.y-meta.height/2)<=1,JSON.stringify({label,meta}))
  }
  const misaligned = await get('.catalog .intro').evaluateAll(rows => rows.flatMap(row=>{
   const box = selector => row.querySelector(selector)?.getBoundingClientRect()
   const pic = box('img'), name = box('.name'), spec = box('.spec'), tags = box('.product-tags')
   const close = (a,b) => Math.abs(a-b) <= 0.5
   const aligned = pic.width === 64 && row.parentElement.clientHeight >= 82 && spec.top - name.bottom >= 4 && close(pic.width,pic.height) &&
     getComputedStyle(row.querySelector('img')).objectFit==='cover' &&
     name.bottom <= spec.top && close(name.left,spec.left) &&
     (tags ? spec.bottom <= tags.top && close(tags.left,spec.left) &&
       close(pic.top,name.top) && close(pic.bottom,tags.bottom)
       : close(pic.top+pic.bottom,name.top+spec.bottom))
   return aligned ? [] : [[row.innerText,pic.height,name.top-pic.top,(tags||spec).bottom-pic.bottom]]
  }))
  assert.deepEqual(misaligned,[])
  for (const selector of ['.catalog .line', '.case-history .case-line']) {
   const errors = await get(selector).evaluateAll(rows => {
    const issues = []
    const visible = row => Array.from(row.children).filter(cell => cell.getClientRects().length)
    if (!rows.length) return issues
    const labels = visible(rows[0])
    for (const row of rows) {
     const cells = visible(row)
     if (cells.length !== labels.length) issues.push(row.innerText)
     cells.forEach((cell, i) => {
      const x = cell.getBoundingClientRect().left
      const style = getComputedStyle(cell)
      if (style.textAlign !== 'left' || Math.abs(x - labels[i].getBoundingClientRect().left) > 0.5 ||
          cell.scrollWidth > cell.clientWidth + 1 || (i > 0 && !cell.classList.contains('logistics-update') && cell.clientHeight > 24)) {
       issues.push([cell.innerText,x,style.textAlign,cell.clientWidth,cell.scrollWidth,cell.clientHeight])
      }
     })
    }
    return issues
   })
   assert.deepEqual(errors,[],selector + ' at ' + width + ': ' + JSON.stringify(errors))
  }
  const failures = await get('.clipped').evaluateAll(els => els.filter(el =>
    el.scrollWidth > el.clientWidth + 1 || el.clientHeight > 21 || el.clientWidth < 12 ||
    (el.innerText !== el.getAttribute('aria-label') && !el.innerText.endsWith('...'))
  ).map(el=>[el.innerText,el.clientWidth,el.scrollWidth,el.clientHeight]))
  assert.deepEqual(failures,[])
  const outside = await get('.catalog .product-tags').evaluateAll(tags => tags.filter(el =>
    el.getBoundingClientRect().right > el.closest('.identity').getBoundingClientRect().right+1
  ).map(el=>el.innerText))
  assert.deepEqual(outside,[])
  assert.equal(data[3],'rgba(0, 0, 0, 0)')
 }

 const emptyTab=async kind=>{
  const empty=get('.case-history .t-empty:visible')
  await empty.waitFor()
  assert.equal(await empty.locator('.t-empty__title').innerText(),kind==='物流' ? '暂无物流信息' : '暂无'+kind+'记录')
  assert.equal(await empty.locator('.t-empty__image svg').count(),1)
  assert.equal(await get('.case-line:visible,.custom-record:visible,.case-meta:visible').count(),0)
 }
 const tooltip = get('.t-tooltip:visible')
 const verifyTip = async (field, selector = '#line-1 .' + field + ' .clipped') => {
  const trigger = get(selector)
  const full = await trigger.getAttribute('aria-label')
  const shown = await trigger.innerText()
  assert.ok(shown.endsWith('...') && full.startsWith(shown.slice(0,-3)), shown)
  await trigger.hover()
  await tooltip.waitFor()
  await page.waitForTimeout(250)
  assert.equal(await tooltip.innerText(), full)
  const textBox = await trigger.boundingBox(), tipBox = await tooltip.boundingBox()
  assert.ok(tipBox.y >= textBox.y + textBox.height - 1, JSON.stringify({textBox,tipBox}))
  await shot('12-' + field, true)
  await page.mouse.move(4,4)
  await tooltip.waitFor({state:'hidden'})
 }
 await page.goto(new URL('preview.html?order=1',base).href)
 await get('.product').first().waitFor()
 await selected(0)
 await layout(1505)
 assert.deepEqual(await get('.case-label').allTextContents(),['物流','售后 (0)'])
 await emptyTab('售后')
 assert.deepEqual(await get('.catalog .labels span').allTextContents(),['商品信息','发货进度'])
 assert.deepEqual(await get('.product .progress').allTextContents(),['2 / 2','未发'])
 assert.equal(await get('.totals div:nth-child(2) b').innerText(),'2')
 const tones=await get('.progress .sent-count, .progress.unsent').evaluateAll(nodes=>nodes.map(n=>getComputedStyle(n).color))
 assert.notEqual(tones[0],tones[1])
 assert.doesNotMatch(await get('.catalog').innerText(), /¥|单价|金额|已退数|售后/)
 assert.match(await get('.totals').innerText(), /单价/)
 await shot('12-order')
 await get('.case-label').first().click()
 await get('.logistics-row').waitFor()
 assert.match(await get('.logistics-row').innerText(),/SF1234567811/)
 assert.equal(await get('.logistics-row').count(),1)
 await get('.case-label').last().click()
 await emptyTab('售后')
 assert.ok(await get('.columns > .panel').evaluateAll(els=>els.every(el=>el.clientHeight < 300)))
 const copy = get('.bar .copy-icon-button')
 assert.equal(await copy.getAttribute('title'),'复制订单号')
 assert.equal(await copy.getAttribute('aria-label'),'复制订单号 XS1797557615206')
 assert.equal((await copy.locator('svg').boundingBox()).width,10)
 for (const field of ['name','spec']) {
  const short=get('#line-2 .' + field + ' .clipped')
  assert.equal(await short.innerText(),await short.getAttribute('aria-label'))
  await short.hover()
  await page.waitForTimeout(360)
  assert.equal(await tooltip.count(),0)
 }
 await get('.product').nth(1).hover()
 const colors=await get('.product').evaluateAll(els=>els.map(el=>getComputedStyle(el).backgroundColor))
 console.log('selected and hover',colors)
 assert.deepEqual(colors,['rgb(242, 243, 255)','rgb(243, 243, 243)'])
 await shot('12-hover',true)
 await click('#line-3')
 await selected(1)
 assert.deepEqual(await get('.case-label').allTextContents(),['物流','售后 (0)'])
 await emptyTab('售后')
 await click('#line-3')
 await selected(1)
 await page.keyboard.press('ArrowUp')
 await selected(0)
 await click('.bar button')
 await get('.orders button').nth(1).click()
 await selected(0)
 assert.deepEqual(await get('.product .progress').allTextContents(),['1 / 1','未发','6 / 6','1 / 1','1 / 1','已预约','未发','2 / 2'])
 assert.deepEqual(await get('.catalog .labels span').allTextContents(),['商品信息','发货进度','售后','已退数'])
 assert.equal(await get('#line-8 .case-summary').innerText(),'3 次')
 assert.equal(await get('#line-8 .returned').innerText(),'1')
 assert.equal(await get('.catalog .case-summary em, .catalog .name .error').count(),0)
 assert.doesNotMatch(await get('.catalog').innerText(),/处理中/)
 assert.deepEqual(await get('#line-1 .product-tags .t-tag').allTextContents(),['手动添加','定制'])
 assert.deepEqual(await get('#line-3 .product-tags .t-tag').allTextContents(),['定制'])
 assert.equal(await get('#line-8 .product-tags').count(),0)
 assert.deepEqual(await get('.case-row > .case-kind').allTextContents(),['退货','换货','换货'])
 assert.equal(await get('#line-1 .case-count').innerText(),'—')
 assert.equal(await get('.case-meta').count(),0)
 const tags = await get('.case-kind .t-tag').evaluateAll(nodes=>nodes.map(n=>getComputedStyle(n).backgroundColor))
 assert.equal(tags.length,3)
 assert.notEqual(tags[0],tags[1])
 assert.equal(tags[1],tags[2])
 await layout(1505)
 assert.deepEqual(await get('.case-label').allTextContents(),['物流','售后 (3)'])
 await shot('12-returned')
 assert.equal(await get('.case-history .t-tabs__nav-item').count(),2)
 await get('.case-row button').nth(1).click()
 await get('.popup:visible').waitFor()
 assert.match(await get('.popup:visible').innerText(),/第二次换货/)
 await shot('12-exchange')
 await page.keyboard.press('Escape')
 await get('.popup:visible').waitFor({state:'hidden'})
 await get('#line-8 .case-summary').hover()
 await tooltip.waitFor()
 assert.match(await tooltip.innerText(),/换货\s*2 次/)
 assert.match(await tooltip.innerText(),/退货\s*1 次/)
 await page.waitForTimeout(240)
 await shot('12-summary',true)
 await page.mouse.move(4,4)
 await tooltip.waitFor({state:'hidden'})
 await click('.case-row button')
 await get('.popup:visible').waitFor()
 assert.match(await get('.popup:visible').innerText(),/两次换货/)
 await page.keyboard.press('Escape')
 await get('.popup:visible').waitFor({state:'hidden'})
 await click('#line-1')
 await selected(1)
 assert.deepEqual(await get('.case-label').allTextContents(),['物流','售后 (0)','定制'])
 assert.equal(await get('.case-row').count(),0)
 assert.match(await get('.custom-record').innerText(),/定制延期 2 天/)
 assert.deepEqual(await get('.description .product-tags .t-tag').allTextContents(),['手动添加','定制'])
 assert.match(await get('.detail').innerText(), /定制延期/)
 await shot('12-custom')
 await get('.case-label').first().click()
 await emptyTab('物流')
 await layout(1505)
 await shot('12-empty-logistics')
 await get('.case-label').filter({hasText:'售后'}).click()
 await emptyTab('售后')
 await layout(1505)
 await shot('12-empty-after-sales')
 await get('.case-label').last().click()
 await get('.custom-record').waitFor()
 await layout(1505)
 // Exercise both catalog tooltips at the narrowest tested width.
 await page.setViewportSize({width:1100,height:860})
 await stable()
 await verifyTip('name')
 await verifyTip('spec')
 await page.setViewportSize({width:1505,height:860})
 await stable()

 await click('#line-2')
 await selected(2)
 assert.equal(await get('#line-2 .case-summary').innerText(),'3 次')
 assert.match(await get('.case-history').innerText(), /2 次处理中/)
 assert.equal(await get('#line-2 .returned').innerText(),'—')
 assert.deepEqual(await get('.case-row span:nth-child(5)').allTextContents(),['处理中','处理中','已完成'])
 await layout(1505)
 assert.equal(await get('#line-2 .progress').textContent(),'6 / 6')
 assert.deepEqual(await get('.case-label').allTextContents(),['物流','售后 (3)'])
 await shot('12-active')
 const logisticsTab = get('.case-label').filter({hasText:'物流'})
 await logisticsTab.click()
 await get('.logistics-row').first().waitFor()
 assert.deepEqual(await get('.logistics-row > span:first-of-type').allTextContents(),['2 件','4 件'])
 assert.deepEqual(await get('.logistics-row > span:last-of-type').allTextContents(),['运输中','已签收'])
 assert.match(await get('.case-history').innerText(),/SF1234567803/)
 assert.match(await get('.case-history').innerText(),/JD1234567802/)
 assert.doesNotMatch(await get('.case-history').innerText(),/SF1234567801|处理中/)
 assert.equal(await get('.case-row:visible,.case-meta:visible').count(),0)
 await layout(1505)
 await shot('12-logistics')
 await get('.case-label').filter({hasText:'售后'}).click()
 await get('.case-row').first().waitFor()
 assert.equal(await get('.case-history .t-tabs__nav-item').count(),2)
 assert.deepEqual(await get('.case-kind .t-tag').allTextContents(),['退货','换货','维修'])
 const typeColors=await get('.case-kind .t-tag').evaluateAll(nodes=>nodes.map(n=>getComputedStyle(n).backgroundColor))
 assert.equal(new Set(typeColors).size,3)
 assert.deepEqual(typeColors.slice(0,2),tags.slice(0,2))
 assert.equal(await get('.popup:visible').count(),0)
 await click('#line-3')
 await selected(3)
 assert.equal(await get('#line-3 .case-summary').innerText(),'1 次')
 assert.match(await get('.case-history').innerText(), /1 次处理中/)
 assert.deepEqual(await get('.case-label').allTextContents(),['物流','售后 (1)','定制'])
 assert.equal(await get('.custom-record:visible').count(),0)
 assert.doesNotMatch(await get('.detail').innerText(),/定制完成|定制信息/)
 assert.equal(await get('.case-row').count(),1)
 assert.equal(await get('.case-kind .t-tag').innerText(),'维修')
 assert.equal(await get('.case-kind .t-tag').evaluate(n=>getComputedStyle(n).backgroundColor),typeColors[2])
 await shot('12-service')
 const customTab=get('.case-label').filter({hasText:'定制'})
 await customTab.click()
 await get('.custom-record').waitFor()
 assert.match(await get('.custom-record').innerText(),/定制完成/)
 assert.match(await get('.custom-record').innerText(),/直径 800 mm/)
 assert.equal(await get('.case-meta:visible,.case-row:visible').count(),0)
 await layout(1505)
 await shot('12-custom-tab')
 await click('.custom-record button')
 await get('.popup:visible').waitFor()
 assert.match(await get('.popup:visible').innerText(),/DZ26120104/)
 await page.keyboard.press('Escape')
 await get('.popup:visible').waitFor({state:'hidden'})
 await get('.case-label').filter({hasText:'售后'}).click()
 await get('.case-row').waitFor()
 assert.match(await get('.case-meta').innerText(),/1 次处理中/)
 await customTab.click()
 await click('#line-6')
 await selected(6)
 assert.deepEqual(await get('.case-label').allTextContents(),['物流','售后 (0)','定制'])
 assert.match(await get('.custom-record').innerText(),/生产中/)
 assert.doesNotMatch(await get('.custom-record').innerText(),/直径 800 mm/)
 await click('#line-3')
 await get('.case-row').waitFor()
 assert.equal(await get('.custom-record:visible').count(),0)
 await click('#line-5')
 await selected(5)
 assert.match(await get('.detail').innerText(),/安装信息/)
 assert.match(await get('.detail .block').innerText(),/已预约/)
 assert.equal(await get('.detail .t-tabs, .detail .t-empty').count(),0)
 await layout(1505)
 await shot('12-installation')
 await click('.detail .block button')
 await get('.popup:visible').waitFor()
 assert.match(await get('.popup:visible').innerText(),/AZ26121801/)
 await page.keyboard.press('Escape')
 await get('.popup:visible').waitFor({state:'hidden'})
 assert.equal(await get('.sends').count(),0)

 for(const width of [1745,1611,1481,1440,1351,1280,1191,1100,1505]){
  await page.setViewportSize({width,height:860})
  await click('#line-1')
  await layout(width)
  await click('#line-2')
  await layout(width)
  await logisticsTab.click()
  await layout(width)
 }
 await page.setViewportSize({width:1745,height:860})
 await page.goto(new URL('preview.html',base).href)
 await selected(0)
 assert.equal(await get('.product[aria-selected=true]').getAttribute('id'),'line-8')
 assert.equal(await get('.case-row').count(),3)
 await layout(1745)
 await shot('12-desktop')
 // Independently scroll both lists in a short viewport using the existing three records.
 const list = get('.catalog [role=listbox]')
 const history = get('.case-history .t-tabs__content')
 const scroll = el=>el.evaluate(node=>node.scrollTop)
 const pinned = () => get('.columns .title, .catalog .labels, .detail .hero, .t-tabs__header, .case-line.labels')
   .evaluateAll(els=>els.map(el=>el.getBoundingClientRect().top))
 await page.setViewportSize({width:1745,height:620})
 await layout(1745)
 const positions=await pinned()
 for (const panel of [list,history]) {
  assert.ok(await panel.evaluate(el=>el.scrollHeight>el.clientHeight && getComputedStyle(el).scrollbarWidth==='none'))
 }
 await list.hover()
 await page.mouse.wheel(0,1000)
 await page.waitForFunction(()=>document.querySelector('.catalog [role=listbox]').scrollTop>0)
 assert.equal(await scroll(history),0)
 const bottom=await scroll(list)
 await history.hover()
 await page.mouse.wheel(0,1000)
 await page.waitForFunction(()=>document.querySelector('.case-history .t-tabs__content').scrollTop>0)
 assert.equal(await scroll(list),bottom)
 assert.deepEqual(await pinned(),positions)
 assert.equal(await page.evaluate(()=>window.scrollY),0)
 assert.ok(await get('.case-row').last().evaluate(el=>el.getBoundingClientRect().bottom<=innerHeight-24))
 assert.ok(await get('.product').last().evaluate(el=>el.getBoundingClientRect().bottom<=innerHeight-24))
 await shot('12-scroll')
 await click('#line-7')
 await page.keyboard.press('Home')
 await selected(0)
 assert.equal(await scroll(list),0)
 assert.equal(await scroll(history),0)
 // Keep records reachable when even the product summary cannot fit above them.
 await page.setViewportSize({width:1280,height:460})
 await stable()
 const detail = get('.detail')
 const heading = await get('.detail .title').boundingBox()
 await detail.evaluate(el=>{el.scrollTop=el.scrollHeight})
 assert.deepEqual(await get('.detail .title').boundingBox(),heading)
 const labelBox=await get('.case-line.labels').boundingBox()
 const finalRow=await get('.case-row').last().boundingBox()
 assert.ok(labelBox.y>=heading.y+heading.height && finalRow.y>=labelBox.y+labelBox.height &&
   finalRow.y+finalRow.height<=460-24, JSON.stringify({heading,labelBox,finalRow}))
 assert.equal(await page.evaluate(()=>window.scrollY),0)
 await page.setViewportSize({width:1745,height:860})
 await stable()
 const detailName = '.description h3 .clipped'
 await get(detailName).hover()
 await page.waitForTimeout(360)
 assert.equal(await tooltip.count(),0)
 await page.goto(new URL('preview.html?long=1',base).href)
 await click('#line-1')
 await selected(1)
 await layout(1745)
 await verifyTip('detail-name',detailName)
 await page.goto(new URL('preview.html?emptyCustom=1',base).href)
 await click('#line-4')
 assert.deepEqual(await get('.case-label').allTextContents(),['物流','售后 (0)','定制'])
 await emptyTab('售后')
 await get('.case-label').last().click()
 await emptyTab('定制')
 await layout(1745)
 await shot('12-empty-custom')
 // Exercise list-style feedback without touching the system clipboard.
 await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:{
   async writeText(value) {window.copied=value}
 }}))
 await copy.click()
 await page.getByText('订单号已复制',{exact:true}).waitFor()
 assert.equal(await page.evaluate(()=>window.copied),'XS1797471183343')
 await page.evaluate(()=>{navigator.clipboard.writeText=async()=>{throw Error('denied')}})
 await copy.press('Enter')
 await page.getByText('复制失败，请重试',{exact:true}).waitFor()
 assert.equal(await get('.popup:visible').count(),0)
 assert.deepEqual(errors,[])
 console.log(browser.version(),'OK')
}finally{await browser.close()}
