import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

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
  const rect=await modal.boundingBox()
  const clip={x:Math.floor(rect.x)-16,y:Math.floor(rect.y)-16,width:Math.ceil(rect.width)+32,height:Math.ceil(rect.height)+32}
  await page.screenshot({clip,path:fileURLToPath(new URL(name+'-'+id+'.png',out)),animations:'disabled',caret:'hide'})
  const size=await sizes()
  console.log(name+' '+id, size.join(' / '))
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
  assert.equal(await root.locator('[data-site]').count(),17)
  assert.deepEqual(await root.locator('[data-section]').evaluateAll(els=>els.map(el=>[el.dataset.section,el.querySelectorAll('[data-site]').length])),
    [['仓库',1],['门店',2],['供应商',6],['租户',8]])
  assert.equal(await site(root,'装点猫中心仓').count(),0)
  assert.equal(await root.locator('[data-site] input:checked').count(),3)
  const search=root.locator('.target-top input')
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
  assert.equal(await root.locator('[data-site] input:checked').count(),5)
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
  await root.getByText('其他地址',{exact:true}).click()
  assert.ok(await button(root,'确认添加').isDisabled())
  await root.getByText('返回地点列表',{exact:true}).click()
  assert.equal(await root.locator('[data-site] input:checked').count(),4)
}
async function compare(name){
  await page.setViewportSize(normal)
  await page.goto(base(name))
  const frame=page.frameLocator('iframe')
  await frame.locator('[data-plan="01"]').waitFor()
  if(name==='picker'){
    assert.equal(await frame.locator('[data-site] input:checked').count(),0)
    await site(frame,'厦门周转仓').click()
  }
  for(const id of plans.slice(1)){
    await page.locator('nav a[href="#'+id+'"]').click()
    await frame.locator('[data-plan="'+id+'"]').waitFor()
    if(name==='picker'){
      assert.equal(await frame.locator('[data-site] input:checked').count(),1)
      if(id!=='04') {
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
  if(name==='picker') assert.equal(await frame.locator('[data-site] input:checked').count(),0)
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
  const capture=process.argv.includes('--capture')
  for(const name of ['confirm','picker']){
    for(const id of plans){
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
    if(!capture)await compare(name)
  }
  if(!capture)await manualAddress()
  assert.deepEqual(errors,[])
  console.log('离线稿渲染通过 '+browser.version()+(capture?'':'，两组方案核对通过'))
}finally{await browser.close()}
