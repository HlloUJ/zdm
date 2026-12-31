// Render only the isolated dialog. Fixtures and styles are bundled in the local HTML.
import {chromium} from 'playwright'
import {fileURLToPath} from 'node:url'
import {writeFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
const dir=new URL('review/',import.meta.url)
const browser=await chromium.launch({headless:true})
const desktop={width:1745,height:860}
const page=await browser.newPage({viewport:desktop,deviceScaleFactor:1,locale:'zh-CN',reducedMotion:'reduce'})
page.setDefaultTimeout(4000)
const errors=[],shots={}
page.on('pageerror',error=>{errors.push(error.message);console.error(error.stack?.slice(0,320))})
page.on('console',message=>{if(message.type()==='error'){errors.push(message.text());console.error(message.text().slice(0,160))}})
await page.route(/^https?:/,route=>{errors.push(route.request().url());return route.abort()})
const el=selector=>page.locator(selector)
const modal=el('.receipt-dialog:visible')
const table=el('.receipt-table')
const at=name=>table.locator('[data-location="'+name+'"]')
const click=async(label,from=modal)=>from.getByText(label,{exact:true}).first().click()
const first='装点猫中心仓',factory='福建石材厂仓库',newSite='厦门周转仓'
async function settle(){
  await page.evaluate(async()=>{await document.fonts.ready;await Promise.all([...document.images].map(i=>i.decode()))})
  await page.mouse.move(1,1)
  await page.waitForTimeout(330)
  assert.deepEqual(errors,[])
}
let run=0
async function load(v,sample='mixed'){
  await page.goto(new URL('dialog.html?run='+(++run)+'#'+v+'/'+sample,dir).href)
  await modal.waitFor()
  await settle()
}
async function capture(name,scope=modal){
  await settle()
  const box=await scope.boundingBox()
  const bounds=await modal.locator('.t-dialog__body').evaluate(e=>[e.scrollWidth-e.clientWidth,e.scrollHeight-e.clientHeight])
  console.log(name,Math.ceil(box.width),Math.ceil(box.height),'overflow',bounds)
  assert.ok(box.y>=0 && box.y+box.height<=page.viewportSize().height+1)
  assert.ok(bounds[0]<=1)
  const clip={x:Math.max(0,Math.floor(box.x)-20),y:Math.max(0,Math.floor(box.y)-16),width:Math.ceil(box.width)+40,height:Math.ceil(box.height)+32}
  await page.screenshot({clip,animations:'disabled',path:fileURLToPath(new URL(name+'.png',dir))})
  shots[name]=[clip.width,clip.height]
}

const designs=['11','12','13','14','15']
async function render(){
  for(const v of designs){
    await load(v)
    await capture(v)
    if(v==='11'){
      await at(factory).locator('[data-toggle-note]').click()
      await capture('11-edit')
    }
    if(v==='14'){
      await at(factory).locator('[data-toggle-note]').click()
      await el('.note-popup:visible').waitFor()
      await capture('14-edit')
    }
    await load(v,'blank')
    await capture(v+'-blank')
  }
  await load('11','first')
  await capture('first-site')
  await load('11','address')
  await capture('new-site')
}

async function checkViewport(){
  await settle()
  const rect=await modal.boundingBox()
  const {width,height}=page.viewportSize()
  assert.ok(rect.x>=0 && rect.y>=0 && rect.x+rect.width<=width+1 && rect.y+rect.height<=height+1)
  const overflow=await modal.evaluate(node=>[...node.querySelectorAll('.t-dialog__body,.receipt-table,.site-row,.site-title,.site-address,.stock,.note,.supplier,.sums')]
    .filter(e=>e.scrollWidth>e.clientWidth+1).map(e=>[e.className,e.innerText.slice(0,25),e.scrollWidth-e.clientWidth]))
  assert.deepEqual(overflow,[])
}
async function save(total){
  await click('确认保存')
  await page.getByText('模拟入库 '+total+' 张',{exact:false}).waitFor()
}
const qty=(scope,key='paid')=>scope.locator('[data-qty="'+key+'"] input')
async function supply(scope){
  await scope.locator('[data-provider] input').click()
  await click('福建石材厂',el('.t-select__list:visible'))
  await el('.t-select__list:visible').waitFor({state:'hidden'})
}

const total=async(value,locations)=>{
  assert.equal(await el('[data-count]').innerText(),String(locations))
  assert.equal(await el('[data-summary] strong').innerText(),String(value))
  if(value) assert.equal(await el('[data-after]').innerText(),String(35+value))
  else assert.equal(await el('[data-after]').count(),0)
}
async function testDesign(v){
  await load(v)
  await checkViewport()
  await total(10,3)
  assert.equal(await at(factory).locator('[data-site-after]').innerText(),'30')
  assert.equal(await at('泉州旗舰店').locator('[data-site-after]').count(),0)
  assert.equal(await modal.locator('[data-provider]').count(),1)
  assert.equal(await at(factory).locator('[data-provider]').count(),1)
  await save(10)
  await click('重新打开入库弹框',el('#app'))
  await modal.getByText('45',{exact:true}).first().waitFor()
  assert.equal(await at(first).locator('[data-current]').innerText(),'11')
  assert.equal(await at(factory).locator('[data-current]').innerText(),'30')
  assert.equal(await at(newSite).locator('[data-current]').innerText(),'2')

  await load(v,'blank')
  assert.equal(await table.locator('.t-checkbox,.t-radio,.titles svg,.field-label svg,[data-provider]').count(),0)
  assert.equal(await modal.getByText('供货方').count(),0)
  const row=at(first)
  await click('确认保存')
  await modal.getByText('请至少填写一处入库数量').waitFor()
  await qty(row).fill('0')
  await row.getByText('请输入正整数',{exact:true}).waitFor()
  await qty(row).fill('3')
  await total(3,1)
  assert.equal(await row.locator('[data-site-after]').innerText(),'11')
  assert.equal(await modal.locator('[data-provider]').count(),0)
  await qty(row,'unpaid').fill('2')
  await total(5,1)
  await click('确认保存')
  await row.getByText('请选择供货方',{exact:true}).waitFor()
  await supply(row)
  await qty(row).fill('')
  await total(2,1)
  await qty(row,'unpaid').fill('')
  await total(0,0)
  assert.equal(await modal.locator('[data-provider],[data-site-after]').count(),0)
  await qty(row,'unpaid').fill('2')
  await row.getByText('请选择供货方',{exact:true}).waitFor()
  await supply(row)
  await qty(row).fill('3')
  await total(5,1)
  assert.equal(await row.locator('[data-site-after]').innerText(),'13')
  const editor=v==='14'?el('.note-popup:visible textarea'):row.locator('textarea')
  if(['11','14','15'].includes(v)) await row.locator('[data-toggle-note]').click()
  await editor.fill('货'.repeat(205))
  assert.equal((await editor.inputValue()).length,200)
  await editor.fill('只放中心仓')
  if(v==='14') {
    await click('完成',el('.note-popup:visible'))
    await el('.note-popup:visible').waitFor({state:'hidden'})
  }
  if(v==='11'||v==='15') await row.locator('[data-toggle-note]').click()
  await qty(at(factory)).fill('1')
  if(['11','14','15'].includes(v)) await at(factory).locator('[data-toggle-note]').click()
  const second=v==='14'?el('[data-notes-for="'+factory+'"]:visible textarea'):at(factory).locator('textarea')
  assert.equal(await second.inputValue(),'')
  await second.fill('仓库独立备注')
  if(v==='14') {
    await click('完成',el('.note-popup:visible'))
    await el('.note-popup:visible').waitFor({state:'hidden'})
  }
  await qty(at(factory)).fill('')
  await total(5,1)
  await save(5)
  await page.setViewportSize({width:639,height:860})
  await load(v)
  await checkViewport()
  if(v==='11') await capture('11-narrow')
  await page.setViewportSize(desktop)
  console.log('OK',v,'two quantities, local supplier and notes, clearing, save and narrow fit')
}
async function compare(){
  await page.goto(new URL('index.html',dir).href)
  const demo=page.frameLocator('iframe')
  await demo.locator('[data-layout="11"]').waitFor()
  for(const v of designs.slice(1)){
    await el('nav button[value="'+v+'"]').click()
    await demo.locator('[data-layout="'+v+'"]').waitFor()
    assert.ok((await el('a#open').getAttribute('href')).endsWith('dialog.html#'+v+'/mixed'))
  }
  await el('select').selectOption('first')
  await demo.getByText('洞石长餐桌',{exact:true}).waitFor()
  await el('select').selectOption('address')
  await demo.locator('[data-region]').waitFor()
  await el('select').selectOption('blank')
  await demo.getByText('当前总库存',{exact:true}).waitFor()
  assert.equal(await demo.locator('[data-provider]').count(),0)
  const input=demo.locator('[data-qty=paid] input').first()
  await input.fill('4')
  await demo.getByText('入库前后总库存',{exact:true}).waitFor()
  await el('#reset').click()
  await demo.getByText('当前总库存',{exact:true}).waitFor()
  assert.equal(await input.inputValue(),'')
  console.log('OK comparison and sample links')
}

async function firstReceipt(){
  const pick=async(place,name)=>{
    await click(place,modal.locator('[data-place]'))
    await modal.locator('[data-site] input').click()
    await click(name,el('.t-select__list:visible'))
    await click('确认新增')
    await at(name).waitFor()
  }
  await load('11','first')
  await pick('装点猫仓库',first)
  await qty(at(first)).fill('6')
  await at(first).locator('[data-toggle-note]').click()
  await at(first).locator('textarea').fill('新货分两地存放')
  await modal.locator('[data-add-site]').click()
  await pick('装点猫门店','厦门湖里店')
  assert.equal(await modal.locator('[data-count]').innerText(),'1')
  await qty(at('厦门湖里店')).fill('4')
  await modal.locator('[data-add-site]').click()
  await click('取消')
  await at(first).waitFor()
  assert.equal(await modal.locator('textarea').inputValue(),'新货分两地存放')
  assert.equal(await modal.locator('[data-after]').innerText(),'10')
  await checkViewport()
  await capture('first-batch')
  await save(10)
  await load('11','address')
  await modal.locator('[data-region] input').click()
  for(const region of ['福建省','福州市','鼓楼区']) await page.getByText(region,{exact:true}).last().click()
  await modal.locator('[placeholder="请输入详细地址"]').fill('光华路 12 号 3 栋')
  await click('确认新增')
  await table.getByText(/光华路 12 号/).waitFor()
  await modal.locator('[data-remove-site]').click()
  assert.equal(await table.getByText(/光华路 12 号/).count(),0)
  await click('取消')
  await el('#app').getByText('重新打开入库弹框').waitFor()
  assert.equal(await el('#app [role=status]').innerText(),'')
  await load('11')
  await qty(at(newSite)).fill('')
  await total(8,2)
  await qty(at(first),'unpaid').fill('4')
  assert.equal(await modal.locator('[data-provider]').count(),2)
  await supply(at(first))
  await qty(at(factory),'unpaid').fill('')
  assert.equal(await modal.locator('[data-provider]').count(),1)
  await qty(at(first)).fill('')
  await total(6,2)
  await save(6)
  await click('重新打开入库弹框',el('#app'))
  await at(first).waitFor()
  assert.equal(await at(first).locator('[data-current]').innerText(),'12')
  assert.equal(await at(factory).locator('[data-current]').innerText(),'27')
  assert.equal(await at(newSite).count(),0)
  console.log('OK first batch, new sites, custom address, independent suppliers and omitted empty rows')
}

try{
  const checkOnly=process.argv.slice(2)
  if(!checkOnly.length) await render()
  for(const v of checkOnly.length?checkOnly:designs) await testDesign(v)
  if(!checkOnly.length) await firstReceipt()
  await compare()
  assert.deepEqual(errors,[])
  if(!checkOnly.length) await writeFile(new URL('render.json',dir),JSON.stringify({browser:browser.version(),viewport:desktop,deviceScaleFactor:1,locale:'zh-CN',shots},null,2)+'\n')
}finally{await browser.close()}
