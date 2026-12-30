import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { classify } from './picker/catalog.ts'

// Eligibility is applied before rendering, searching and counting the catalog.
function checkEligibility() {
  const warehouse={kind:'supplyWarehouse',status:'enabled'}
  const city={kind:'store',type:'cityPartner',status:'enabled',tenantStatus:'enabled'}
  const finished={...city,type:'finishedSupplier'}
  const supplier={kind:'supplier',ownerScope:'platform',status:'enabled'}
  const active=[warehouse,city,finished,supplier]
  assert.deepEqual(active.map(classify),['平台仓库','合伙人门店','内部供应商','外部供应商'])
  for(const source of active) assert.equal(classify({...source,status:'disabled'}),undefined)
  for(const excluded of [undefined,{...city,tenantStatus:'disabled'},{...city,type:'slabSupplier'},
    {...city,type:'factory'},{...supplier,ownerScope:'store'},{...supplier,status:undefined}]) {
    assert.equal(classify(excluded),undefined)
  }
}

// Render just the two local design previews. The background is the shared offline fixture.
const out=new URL('./review/',import.meta.url)
const plans=['01','02','03','04','05']
const errors=[]
const normal={width:1745,height:860}
const browser=await chromium.launch({headless:true})
const context=await browser.newContext({locale:'zh-CN',viewport:normal,deviceScaleFactor:1,reducedMotion:'reduce'})
await context.route(/^https?:/,route=>{errors.push(route.request().url());return route.abort()})
const page=await context.newPage()
page.setDefaultTimeout(4800)
page.on('pageerror',e=>{console.error(e.stack?.slice(0,380));errors.push(e.message)})
page.on('console',m=>{if(m.type()==='error') errors.push(m.text().slice(0,180))})
const base=name=>new URL(name+'.html',out).href
const modal=page.locator('.t-dialog:visible')
const go=(name,id)=>page.goto(base(name)+'?plan='+id+(name==='picker'?'&sample=selected':''))
const button=(root,name)=>root.getByRole('button',{name,exact:true})
const site=(root,label)=>root.locator('[data-site="'+label+'"]')
const chosen=root=>root.locator('[data-site] [aria-pressed="true"],[data-site] input:checked')
const sample=[
  ['装点猫中心仓',4,[['厦门周转仓',1],['泉州旗舰店',1],['厦门湖里店',1],['福建石材厂仓库',1]]],
  ['泉州旗舰店',2,[['厦门湖里店',1],['装点猫中心仓',1]]],
  ['福建石材厂仓库',4,[['泉州旗舰店',2],['装点猫中心仓',2]]],
]

async function ready(){
  await page.mouse.move(1,1)
  await page.evaluate(async()=>{
    const tick=()=>new Promise(resolve=>requestAnimationFrame(resolve))
    await document.fonts.ready
    await Promise.all([...document.images].map(image=>image.decode()))
    await tick()
    await Promise.allSettled(document.getAnimations().filter(a=>a.effect?.getComputedTiming().iterations!==Infinity).map(a=>a.finished))
    await tick()
    await tick()
  })
}

async function sizes(){
  return modal.evaluate(el=>{
    const {top,bottom,left,right,width,height}=el.getBoundingClientRect()
    const list=el.querySelector('.target-scroll,.alloc-review-scroll')
    return [Math.round(width),Math.round(height),Math.round(Math.min(top,innerHeight-bottom)),Math.round(Math.min(left,innerWidth-right)),
      list.scrollHeight-list.clientHeight,Math.max(el.scrollWidth-el.clientWidth,list.scrollWidth-list.clientWidth)]
  })
}
async function render(name,id){
  await page.setViewportSize(normal)
  await go(name,id)
  await modal.locator('[data-plan="'+id+'"]').waitFor()
  await ready()
  await captureDialog(modal,name+'-'+id)
  const size=await sizes()
  console.log(name+' '+id, size.join(' / '))
}
async function captureDialog(dialog,name){
  const rect=await dialog.boundingBox()
  const clip={x:Math.floor(rect.x)-16,y:Math.floor(rect.y)-16,width:Math.ceil(rect.width)+32,height:Math.ceil(rect.height)+32}
  await page.screenshot({clip,path:fileURLToPath(new URL(name+'.png',out)),animations:'disabled',caret:'hide'})
}
async function checkConfirm(root,id){
  const actual=await root.locator('[data-source]').evaluateAll(nodes=>nodes.map(node=>[
    node.dataset.source,Number(node.querySelector('[data-out]').innerText),
    [...node.querySelectorAll('[data-in]')].map(dest=>[dest.dataset.in,Number(dest.querySelector('[data-amount]').innerText)])
  ]))
  assert.deepEqual(actual,sample)
  assert.deepEqual(await root.locator('.sums b,.sums strong').allInnerTexts(),['3','5','10'])
  const text=await root.innerText()
  assert.match(text,/299661244026/)
  assert.match(text,/岩板圆餐桌/)
  assert.doesNotMatch(text,/库存变化|购买状态|原库存|调入后|最终库存|备注|张/)
  if(id==='05') assert.ok(await root.locator('thead th').evaluateAll(nodes=>nodes.every(cell=>{
    const label=document.createRange()
    label.selectNodeContents(cell)
    return label.getClientRects().length===1
  })), '数量表头应当完整单行展示')
  if(id==='02') assert.deepEqual(await root.locator('[data-received]').allInnerTexts(),['1','3','2','1','3'])
  await root.locator('[data-amount]').first().hover()
  const colors=await root.locator('[data-source]').evaluateAll(nodes=>nodes.map(el=>getComputedStyle(el).backgroundColor))
  assert.notEqual(colors[0],colors[1])
  assert.equal(colors[1],colors[2])
}
async function checkPicker(root,id){
  const groups=id==='05' ? [['平台仓库',2],['合伙人门店',6],['内部供应商',2],['外部供应商',6]] : [['仓库',1],['门店',2],['供应商',6],['租户',8]]
  assert.equal(await root.locator('[data-site]').count(),id==='05'?16:17)
  assert.deepEqual(await root.locator('[data-section]').evaluateAll(els=>els.map(el=>[el.dataset.section,el.querySelectorAll('[data-site]').length])),groups)
  assert.equal(await site(root,'装点猫中心仓').count(),0)
  assert.equal(await chosen(root).count(),3)
  const search=root.locator('.target-top input,.site-search input')
  const start=await search.boundingBox()
  await search.fill('福建石材厂')
  const end=await search.boundingBox()
  assert.ok(Math.abs(start.y-end.y)<=1,'筛选时保持搜索框位置')
  await search.press('Enter')
  assert.equal(await root.locator('[data-site]').count(),2)
  await site(root,'福建石材厂仓库').click()
  await search.fill('未找到地址123')
  assert.equal(await root.getByText('未找到匹配的调入地点').count(),1)
  await search.fill('湖映家居馆')
  assert.equal(await root.locator('[data-site]').count(),1)
  await site(root,'厦门湖里店').click()
  await search.fill('')
  assert.equal(await chosen(root).count(),5)
  if(id==='04'){
    await root.locator('.target-index button').last().click()
    assert.ok(await root.locator('.target-scroll').evaluate(el=>el.scrollTop>0))
  }
  if(id==='05'){
    await button(root,'移除水头成品库').click()
    assert.equal(await root.locator('.picked-list > div').count(),4)
  }else{
    await root.getByText('查看已选',{exact:true}).click()
    assert.equal(await root.locator('[data-site]').count(),5)
    await root.getByText('显示全部',{exact:true}).click()
  }
  await root.getByText('清空',{exact:true}).click()
  assert.ok(await button(root,'确认添加').isDisabled())
  for(const label of ['厦门周转仓','泉州旗舰店','水头成品库','晋江万达店']) await site(root,label).click()
  assert.ok(await button(root,'确认添加').isEnabled())
  if(id==='05') {
    assert.equal(await root.getByText('其他地址',{exact:true}).count(),0)
    assert.equal(await root.locator('.target-from,.target-top,.t-checkbox,input[type="checkbox"]').count(),0)
    assert.equal(await root.locator('[data-site] [aria-pressed="true"]').count(),4)
  } else {
    await root.getByText('其他地址',{exact:true}).click()
    assert.ok(await button(root,'确认添加').isDisabled())
    await root.getByText('返回地点列表',{exact:true}).click()
  }
  assert.equal(await chosen(root).count(),4)
}
async function compare(name){
  await page.setViewportSize(normal)
  await page.goto(base(name))
  const frame=page.frameLocator('iframe')
  await frame.locator('[data-plan="01"]').waitFor()
  if(name==='picker'){
    assert.equal(await chosen(frame).count(),0)
    await site(frame,'厦门周转仓').click()
  }
  for(const id of plans.slice(1)){
    await page.locator('nav a[href="#'+id+'"]').click()
    await frame.locator('[data-plan="'+id+'"]').waitFor()
    if(name==='picker'){
      assert.equal(await chosen(frame).count(),1)
      if(id==='04') await site(frame,'水头一号仓').click()
      if(id==='05') {
        assert.equal(await frame.locator('[data-picked="水头一号仓"]').count(),0)
        // Four rows fit at full height. Keep checking scrolling in a shorter window.
        await page.setViewportSize({width:1440,height:720})
        await ready()
        const results=frame.locator('.target-scroll')
        assert.ok(await results.evaluate(el=>el.scrollWidth<=el.clientWidth && getComputedStyle(el).scrollbarWidth==='none'))
        await site(frame,'安溪组装车间').scrollIntoViewIfNeeded()
        assert.ok(await results.evaluate(el=>el.scrollTop>0))
      } else if(id!=='04') {
        const overflow=await frame.locator('.target-scroll').evaluate(el=>el.scrollHeight-el.clientHeight)
        assert.ok(overflow<=1,'默认评审高度应能平铺显示 '+id+'，超出 '+overflow)
      }
    }
  }
  await button(frame,'取消').click()
  await frame.locator('.t-dialog:visible').waitFor({state:'hidden'})
  await page.locator('nav a[href="#01"]').click()
  await frame.locator('[data-plan="01"]').waitFor()
  await button(page,'重置当前方案').click()
  await frame.locator('[data-plan="01"]').waitFor()
  if(name==='picker') assert.equal(await chosen(frame).count(),0)
}
const form=page.locator('.target-dialog:visible')
const addressDialog=page.locator('.site-address-dialog:visible')
const tab=label=>form.getByRole('tab',{name:label,exact:true})

async function bounds(width,height){
  await page.setViewportSize({width,height})
  await ready()
  const metrics=await sizes()
  const [w,h,y,x,,overflow]=metrics
  const inset=width>991?48:16
  assert.deepEqual([w,h],[Math.min(1476,width-2*inset),Math.min(764,height-96)],'弹框仅在窗口不足时缩小')
  assert.ok(y>=48 && x>=inset && !overflow && w<=width-2*inset && h<=height-96, width+' × '+height+' '+metrics)
  const fits=await form.evaluate(dialog=>{
    const rect=node=>node.getBoundingClientRect()
    const left=dialog.querySelector('.site-catalog'), right=dialog.querySelector('.target-picked')
    const a=rect(left), b=rect(right), box=rect(dialog), actions=rect(dialog.querySelector('.t-dialog__footer'))
    const nodes=dialog.querySelectorAll('.site-catalog,.target-scroll,.target-option,.picked-list,.target-picked,.picked-address,.site-tabs,.option-address,.option-unit')
    return [
      a.right+12<=b.left || a.bottom+12<=b.top,
      a.bottom<=actions.top+1 && b.bottom<=actions.top+1 && actions.bottom<=box.bottom+1,
      [...nodes].filter(node=>node.scrollWidth>node.clientWidth+1).map(node=>node.className),
    ]
  })
  assert.deepEqual(fits,[true,true,[]],width+' × '+height+' 栏间距、底部按钮或换行异常 '+JSON.stringify(fits))
  return metrics
}

// The item footprint is independent of the number of results and the active tab.
async function checkTiles(columns){
  const cards=await form.locator('.catalog-items [data-site]').evaluateAll(nodes=>nodes.map(node=>{
    const {x,y,width,height}=node.getBoundingClientRect()
    return [x,y,width,height,getComputedStyle(node).borderWidth]
  }))
  assert.ok(cards.length)
  assert.equal(cards.filter(card=>card[1]===cards[0][1]).length,columns)
  assert.ok(cards.every(([, ,width,height,border])=>width===256 && height===116 && border==='1px'),JSON.stringify(cards))
}

async function checkCatalogLayout(){
  const layout=await form.locator('.site-catalog').evaluate(catalog=>{
    const target=selector=>catalog.querySelector(selector)
    const box=selector=>target(selector).getBoundingClientRect()
    const tabs=box('.t-tabs__nav-item-wrapper')
    const last=catalog.querySelectorAll('[data-site]')[3].getBoundingClientRect()
    const address=target('.option-address')
    const margins=new Set()
    for(const el of catalog.querySelectorAll('.option-address')){
      const rect=el.getBoundingClientRect()
      const lineHeight=parseFloat(getComputedStyle(el).lineHeight)
      if(rect.height<=lineHeight) continue
      const range=document.createRange()
      range.selectNodeContents(el)
      const firstLine=[...range.getClientRects()].filter(part=>part.top<rect.top+lineHeight/2)
      const right=Math.max(...firstLine.map(part=>part.right))
      margins.add(Math.round(el.closest('[data-site]').getBoundingClientRect().right-right))
    }
    const title=getComputedStyle(target('.option-site'))
    return {
      edges:[box('[data-site]').left-tabs.left,last.right-box('.site-search .t-input').right],
      border:getComputedStyle(catalog).borderWidth,
      tabLine:getComputedStyle(target('.t-tabs__nav-container'),'::after').display,
      searchLine:getComputedStyle(target('.site-search')).borderBottomWidth,
      name:[title.fontSize,title.fontWeight,title.whiteSpace,title.overflowWrap],
      firstLineInsets:[...margins],
      units:[...address.querySelectorAll('.address-unit')].map(el=>[el.textContent,el.clientHeight]),
    }
  })
  assert.deepEqual(layout,{
    edges:[0,0],border:'0px',tabLine:'none',searchLine:'0px',
    name:['12px','600','normal','anywhere'],firstLineInsets:[13],units:[['A 区',20],['8 号库',20]],
  })
}

async function checkTileFeedback(){
  const item=site(form,'泉州东海店')
  const colors=tile=>tile.evaluate(el=>{
    const {backgroundColor,borderColor}=getComputedStyle(el)
    return {backgroundColor,borderColor}
  })
  const idle=await colors(item)
  assert.notEqual(idle.borderColor,idle.backgroundColor)
  const trigger=item.locator('.option-site')
  await item.hover()
  const hover=await colors(item)
  assert.notEqual(hover.backgroundColor,idle.backgroundColor)
  assert.equal(hover.borderColor,hover.backgroundColor)
  await item.click()
  const pickedHover=await colors(item)
  assert.equal(pickedHover.borderColor,pickedHover.backgroundColor)
  await ready()
  const selected=await colors(item)
  assert.notEqual(selected.backgroundColor,idle.backgroundColor)
  assert.notEqual(selected.backgroundColor,hover.backgroundColor)
  assert.equal(pickedHover.backgroundColor,selected.backgroundColor)
  assert.notEqual(selected.borderColor,selected.backgroundColor)
  assert.equal(await trigger.getAttribute('aria-pressed'),'true')
  const other=site(form,'泉州旗舰店')
  await other.hover()
  assert.deepEqual(await colors(other),hover)
  await captureDialog(form,'picker-05-hover')
  await trigger.press('Space')
  assert.equal(await trigger.getAttribute('aria-pressed'),'false')
  assert.deepEqual(await colors(item),idle)
  await page.mouse.move(1,1)
  assert.deepEqual(await colors(other),idle)
  assert.equal(await form.locator('[data-picked]').count(),0)
}

async function checklist(){
  const missing='泉州备货仓'
  const pending=site(form,missing)
  const toggle=pending.locator('.option-site')
  const selected=form.locator('.picked-list [data-picked]')
  const order=()=>selected.evaluateAll(nodes=>nodes.map(node=>node.dataset.picked))
  await page.setViewportSize(normal)
  await page.goto(base('picker-05'))
  await form.locator('.site-checklist').waitFor()
  const initial=await bounds(1745,860)
  await checkTiles(4)
  await checkCatalogLayout()
  await checkTileFeedback()
  assert.equal(await selected.count(),0)
  assert.deepEqual(await form.locator('[role="tab"]').evaluateAll(tabs=>tabs.map(el=>el.firstChild.textContent.trim())),
    ['全部','平台仓库','合伙人门店','内部供应商','外部供应商'])
  const groups=await form.locator('[data-section]').evaluateAll(nodes=>nodes.map(group=>[
    group.dataset.section,[...group.querySelectorAll('[data-site]')].map(tile=>tile.dataset.site),
  ]))
  assert.deepEqual(groups,[
    ['平台仓库',['厦门周转仓','泉州备货仓']],
    ['合伙人门店',['泉州旗舰店','厦门湖里店','晋江万达店','泉州东海店','福州鼓楼店','厦门集美店']],
    ['内部供应商',['南安成品仓','晋江配件库']],
    ['外部供应商',['福建石材厂仓库','水头成品库','泉州五金厂仓库','洛江配件库','安溪家具厂仓库','安溪组装车间']],
  ])
  for(const [type,sites] of groups) {
    const labels=await form.locator('[data-section="'+type+'"] .option-category').allInnerTexts()
    assert.deepEqual(labels,sites.map(()=>type))
  }
  assert.equal(await form.locator('.option-address:not(.needs-address)').count(),15)
  assert.equal(await form.locator('.needs-address').count(),1)
  assert.ok(await button(form,'确认添加').isDisabled())
  const additions=['厦门湖里店','晋江配件库','厦门集美店','洛江配件库']
  for(const name of additions) await site(form,name).click()
  // Restore the top of the catalog after the last row scrolls into the automation's focus area.
  await form.locator('#site-results').evaluate(node=>node.scrollTop=0)
  await ready()
  assert.deepEqual(await order(),additions.slice().reverse())
  await captureDialog(form,'picker-05-order')
  await button(form,'移除晋江配件库').click()
  await site(form,'晋江配件库').click()
  assert.deepEqual(await order(),['晋江配件库','洛江配件库','厦门集美店','厦门湖里店'])
  await form.getByText('清空',{exact:true}).click()
  for(const [type,n,siteName] of [['合伙人门店',6,'晋江万达店'],['内部供应商',2,'南安成品仓'],['外部供应商',6,'水头成品库']]){
    await tab(type).click()
    assert.equal(await tab(type).getAttribute('aria-selected'),'true')
    assert.equal(await form.locator('[data-site]').count(),n)
    await checkTiles(Math.min(n,4))
    assert.deepEqual((await sizes()).slice(0,4),initial.slice(0,4))
    const record=site(form,siteName)
    await record.click()
    assert.equal(await selected.first().locator('.picked-address').innerText(),await record.locator('.option-address').innerText())
  }
  await tab('平台仓库').click()
  const warehouse=await bounds(1745,860)
  await checkTiles(2)
  assert.deepEqual(warehouse.slice(0,4),initial.slice(0,4))
  assert.deepEqual(await order(),['水头成品库','南安成品仓','晋江万达店'])
  assert.equal(await form.locator('[data-site]').count(),2)
  assert.equal(await form.locator('.edit-site-address').count(),0)
  await pending.click()
  await addressDialog.waitFor()
  assert.equal(await selected.count(),3)
  assert.ok(await button(addressDialog,'确认保存').isDisabled())
  await button(addressDialog,'取消').click()
  await addressDialog.waitFor({state:'hidden'})
  assert.equal(await toggle.getAttribute('aria-pressed'),'false')
  assert.equal(await selected.count(),3)
  await pending.click()
  await page.keyboard.press('Escape')
  await addressDialog.waitFor({state:'hidden'})
  await form.waitFor()
  await form.getByText('清空',{exact:true}).click()
  await pending.click()
  await addressDialog.waitFor()
  assert.equal(await addressDialog.locator('.address-location').innerText(),missing)
  await addressDialog.getByPlaceholder('请选择省市区').click()
  for(const name of ['福建省','泉州市','丰泽区']) await page.getByText(name,{exact:true}).last().click()
  const field=addressDialog.getByPlaceholder('请输入详细地址')
  await field.fill('   ')
  assert.ok(await button(addressDialog,'确认保存').isDisabled())
  const street='东海街道海星路 28 号 2 号库'
  await field.fill(street)
  await field.blur()
  await ready()
  await captureDialog(addressDialog,'picker-05-address')
  await button(addressDialog,'确认保存').click()
  await addressDialog.waitFor({state:'hidden'})
  const saved='福建省泉州市丰泽区'+street
  assert.equal(await pending.locator('.option-address').innerText(),saved)
  assert.equal(await selected.locator('.picked-address').innerText(),saved)
  assert.equal(await toggle.getAttribute('aria-pressed'),'true')
  await ready()
  await captureDialog(form,'picker-05-filled')
  const leftPen=button(pending,'修改'+missing+'的详细地址')
  const rightPen=button(selected,'修改'+missing+'的详细地址')
  assert.equal(await form.locator('.edit-site-address').count(),2)
  for(const pen of [leftPen,rightPen]){
    assert.ok(await pen.evaluate(node=>{
      const icon=node.querySelector('svg')
      const {width,height}=icon.getBoundingClientRect()
      const text=getComputedStyle(node.parentElement)
      return width===parseFloat(text.fontSize) && height===width && getComputedStyle(icon).color===text.color
    }),'铅笔尺寸和颜色应与地址文字一致')
  }
  await leftPen.click()
  await addressDialog.getByText('修改详细地址',{exact:true}).waitFor()
  assert.equal(await field.inputValue(),street)
  assert.ok(await button(addressDialog,'确认保存').isEnabled())
  await field.fill('临时改动')
  await button(addressDialog,'取消').click()
  await addressDialog.waitFor({state:'hidden'})
  assert.equal(await pending.locator('.option-address').innerText(),saved)
  assert.equal(await selected.locator('.picked-address').innerText(),saved)
  await rightPen.click()
  assert.equal(await field.inputValue(),street)
  const revisedStreet='东海街道海星路 28 号 3 号库'
  const revised='福建省泉州市丰泽区'+revisedStreet
  await field.fill(revisedStreet)
  await button(addressDialog,'确认保存').click()
  await addressDialog.waitFor({state:'hidden'})
  assert.equal(await selected.count(),1)
  assert.equal(await toggle.getAttribute('aria-pressed'),'true')
  assert.equal(await pending.locator('.option-address').innerText(),revised)
  assert.equal(await selected.locator('.picked-address').innerText(),revised)
  await button(form,'移除'+missing).click()
  assert.equal(await selected.count(),0)
  await leftPen.click()
  assert.equal(await field.inputValue(),revisedStreet)
  await button(addressDialog,'确认保存').click()
  await addressDialog.waitFor({state:'hidden'})
  assert.equal(await selected.count(),0)
  assert.equal(await toggle.getAttribute('aria-pressed'),'false')
  await pending.click()
  assert.equal(await addressDialog.count(),0)
  await tab('全部').click()
  const search=form.locator('.site-search input')
  await search.fill('南安石业')
  assert.equal(await form.locator('[data-site]').count(),0)
  assert.deepEqual(await form.locator('[role="tab"] span').allInnerTexts(),['0','0','0','0','0'])
  await search.fill('森木家具')
  assert.deepEqual(await form.locator('[role="tab"] span').allInnerTexts(),['2','0','0','2','0'])
  await search.fill('无匹配地点')
  await form.getByText('未找到匹配的调入地点',{exact:true}).waitFor()
  assert.deepEqual((await sizes()).slice(0,4),initial.slice(0,4))
  await search.fill('海星路')
  await checkTiles(1)
  assert.deepEqual((await sizes()).slice(0,4),initial.slice(0,4))
  assert.equal(await form.locator('[data-site]').count(),1)
  assert.equal(await pending.locator('.option-address').innerText(),revised)
  await search.fill('')
  await tab('全部').press('ArrowRight')
  assert.equal(await tab('平台仓库').getAttribute('aria-selected'),'true')
  await tab('平台仓库').press('Home')
  assert.equal(await tab('全部').getAttribute('aria-selected'),'true')
  for(const name of ['厦门周转仓','泉州旗舰店','厦门湖里店','晋江万达店','南安成品仓','水头成品库']) await site(form,name).click()
  assert.deepEqual((await sizes()).slice(0,4),initial.slice(0,4))
  const list=form.locator('.picked-list')
  await selected.last().scrollIntoViewIfNeeded()
  assert.ok(await list.evaluate(node=>node.scrollTop>0))
  await site(form,'洛江配件库').click()
  await ready()
  assert.equal(await selected.first().getAttribute('data-picked'),'洛江配件库')
  assert.equal(await list.evaluate(node=>node.scrollTop),0)
  await button(form,'移除洛江配件库').click()
  for(const [w,h] of [[1440,900],[1366,768],[1184,808],[1024,680],[820,680],[680,710]]){
    await bounds(w,h)
    if(w>=1366) {
      const firstRow=await form.locator('.catalog-items [data-site]').evaluateAll(tiles=>
        tiles.filter(tile=>tile.offsetTop===tiles[0].offsetTop).length)
      assert.equal(firstRow,4,w+' 像素宽度下应保留四列')
    }
    assert.equal(await selected.count(),7)
    assert.ok(await form.locator('.picked-list').evaluate(node=>node.clientHeight>0 && node.scrollHeight>node.clientHeight))
  }
  await button(form,'确认添加').click()
  await form.waitFor({state:'hidden'})
  await page.getByText('已添加 7 处调入地点',{exact:true}).waitFor()
  console.log('05 固定弹框、四列对齐、地址右边距、已选倒序、重选置顶与滚动、悬停点选、手填地址编辑与取消、跨分类搜索、键盘操作和 7 处添加通过',initial.slice(0,2),warehouse.slice(0,2))
}

async function manualAddress(){
  await page.goto(base('picker')+'?plan=03')
  await modal.getByText('其他地址',{exact:true}).click()
  await modal.getByPlaceholder('请选择存放单位').click()
  await page.locator('[data-directories]:visible').getByRole('tab',{name:'租户'}).click()
  await page.locator('.t-select-option:visible').filter({hasText:'悦居家居'}).click()
  await modal.getByPlaceholder('请选择省市区').click()
  for(const name of ['福建省','福州市','鼓楼区']) await page.getByText(name,{exact:true}).last().click()
  await modal.getByPlaceholder('请输入详细地址').fill('光华路 12 号')
  await button(modal,'确认添加').click()
  await page.getByText('已添加 1 处调入地点',{exact:true}).waitFor()
}
try {
  checkEligibility()
  const capture=process.argv.includes('--capture')
  const only05=process.argv.includes('--picker-05')
  for(const name of ['confirm','picker']){
    for(const id of plans){
      if(only05 && (name!=='picker' || id!=='05'))continue
      await render(name,id)
      if(capture)continue
      const size=await sizes()
      assert.ok(size[2]>=47 && size[3]>=47 && size[5]<=1)
      if(name==='confirm') await checkConfirm(modal,id)
      else await checkPicker(modal,id)
      await page.setViewportSize({width:1024,height:680})
      await ready()
      const compact=await sizes()
      assert.ok(compact[2]>=47 && compact[3]>=29 && compact[5]<=1,name+id+' '+compact)
      const main=name==='confirm'?'确认调拨':'确认添加'
      await button(modal,main).click()
      await modal.waitFor({state:'hidden'})
      await page.getByText(name==='confirm'?'已模拟确认调拨，合计 10':'已添加 4 处调入地点',{exact:true}).waitFor()
    }
    if(!capture && !only05)await compare(name)
  }
  if(!capture){
    if(!only05)await manualAddress()
    await checklist()
  }
  assert.deepEqual(errors,[])
  console.log('离线稿渲染通过 '+browser.version()+(capture?'':only05?'，添加地点 05 核对通过':'，两组方案核对通过'))
}finally{await browser.close()}
