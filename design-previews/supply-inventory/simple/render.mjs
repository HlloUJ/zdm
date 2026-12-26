// Render only this task's isolated file. No connection to a running application.
import { chromium } from 'playwright'
import { writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'

const dir=new URL('./review/',import.meta.url)
const url=new URL('flows.html',dir).href
const browser=await chromium.launch({headless:true})
const context=await browser.newContext({viewport:{width:1600,height:1000},deviceScaleFactor:1,locale:'zh-CN',reducedMotion:'reduce'})
const errors=[], shots=[]
await context.route(/^https?:/,r=>{ errors.push(r.request().url().slice(0,120)); return r.abort() })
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
  await page.screenshot({path:fileURLToPath(new URL(name+'.png',dir)),animations:'disabled'})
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
const note=t=>el(dialog+' input[placeholder*="备注"]').fill(t)
const source=i=>el(dialog+' .source-choice').nth(i).click()
const choose=async (owner,warehouse)=>{
  await click('.choose-owner',owner)
  await click('.choose-site',warehouse)
}
async function totals(expected,id=first) {
  const values=await Promise.all(['self','vendor','total'].map(k=>el('[data-'+k+'="'+id+'"]').innerText()))
  assert.deepEqual(values.map(n=>Number(n.match(/\d+/)[0])),expected)
}
async function distribution(expected,id=first) {
  const rows=el('[data-stock="'+id+'"] .owner-row')
  await rows.first().waitFor()
  assert.deepEqual((await rows.allInnerTexts()).map(t=>t.trim().split(/\s+/).slice(0,2).join(' ')),expected)
}
async function load(){
  await page.goto(url)
  await el('[data-stock="'+first+'"]').waitFor()
  await settle()
}
async function reset(){
  await click('.sample-tools','重置体验')
  await click('.t-dialog:visible','确认重置')
  await el('.t-dialog:visible').waitFor({state:'hidden'})
  await totals([15,20,35])
}
try{
  await load()
  await totals([15,20,35])
  await shot('01-stock')
  await distribution(['装点猫 10','装点猫 5','福建石材厂 20'])
  await open('入库')
  await choose('装点猫','福建石材厂仓库')
  await fill(5);await note('新到 5 张，暂存在工厂')
  await shot('02-in')
  await submit()
  await totals([20,20,40])
  await distribution(['装点猫 10','装点猫 10','福建石材厂 20'])
  await shot('03-received')
  await open('出库')
  await source(1)
  await fill(11)
  await el(dialog).getByText(/请减少数量/).waitFor()
  assert.equal(await el(dialog+' button').filter({hasText:'确认保存'}).isDisabled(),true)
  await shot('04-limit')
  await fill(5);await note('从工厂发出 5 张自有货')
  await shot('05-out')
  await submit()
  await totals([15,20,35])
  await distribution(['装点猫 10','装点猫 5','福建石材厂 20'])
  await shot('06-issued')
  await open('变更货主')
  await source(2)
  await fill(5);await note('装点猫买下 5 张，货留在工厂')
  await shot('07-change')
  await submit()
  await totals([20,15,35])
  await distribution(['装点猫 10','装点猫 10','福建石材厂 15'])
  await shot('08-changed')
  await click('[data-stock="'+first+'"]','变动记录')
  await el('.record').first().waitFor()
  assert.equal(await el('.record').count(),3)
  await shot('09-history')
  await click('.stock-history','关闭')
  await reset()
  const search=t=>el('.stock-search input').fill(t)
  const zero='P200378'
  await search('P200378')
  await totals([0,0,0],zero)
  assert.equal(await el('.sku-actions').count(),1)
  assert.equal(await el('[data-actions="'+zero+'"] .t-is-disabled').count(),2)
  await open('入库',zero)
  await click(dialog,'确认保存')
  await el(dialog).getByText('请选择货主',{exact:true}).waitFor()
  await choose('泉州五金厂','装点猫中心仓')
  for(const bad of ['0','-1','0.6','abc']){
    await fill(bad)
    assert.equal(await el(dialog+' button').filter({hasText:'确认保存'}).isDisabled(),true)
  }
  await fill(6)
  await note('供应商存放在中心仓的桌腿')
  await shot('10-first')
  await submit()
  await totals([0,6,6],zero)
  await distribution(['泉州五金厂 6'],zero)
  await open('变更货主',zero)
  await fill(7)
  await el(dialog).getByText(/请减少数量/).waitFor()
  await fill(6)
  await submit()
  await totals([6,0,6],zero)
  await distribution(['装点猫 6'],zero)
  await open('变更货主',zero);await fill(1);await submit()
  await totals([5,1,6],zero)
  await open('出库',zero);await source(0);await fill(5);await submit()
  await totals([0,1,1],zero)
  await open('出库',zero);await fill(1);await submit()
  await totals([0,0,0],zero)
  await click('[data-stock="'+zero+'"]','变动记录')
  assert.equal(await el('.record').count(),5)
  await page.keyboard.press('Escape')
  await el('.stock-history').waitFor({state:'hidden'})
  await search('配件')
  assert.equal(await el('.sku-actions').count(),3)
  await search('zzzz')
  await click('.stock-page','查看全部商品')
  await totals([15,20,35])
  await open('入库')
  await choose('福建石材厂','装点猫中心仓');await fill(3);await click(dialog,'取消')
  await totals([15,20,35])
  await open('出库')
  await source(0);await fill(2);await page.keyboard.press('Escape')
  await el(dialog).waitFor({state:'hidden'})
  await totals([15,20,35])
  await open('变更货主')
  await source(0);await fill(3);await source(2);await click(dialog,'取消')
  await totals([15,20,35])
  await click('[data-stock="'+first+'"]','变动记录')
  await el('.stock-history').getByText(/本次体验还没有/).waitFor()
  await click('.stock-history','关闭')
  await reset()
  const firstExpand=el('button[aria-label*="岩板圆餐桌"][aria-label*="1.5"]').first()
  await firstExpand.press('Enter')
  await el('[data-stock="'+first+'"]').waitFor({state:'hidden'})
  await firstExpand.press('Enter')
  await el('[data-stock="'+first+'"]').waitFor()
  const identity=el('.identity-name')
  assert.equal(await identity.innerText(),'供应链协同系统')
  const sizes=[[1366,768],[1280,720],[960,800]]
  for(const [width,height] of sizes){
    await page.setViewportSize({width,height})
    await load()
    const setup=await el('[data-actions="'+first+'"]').evaluate(e=>{
      const box=e.getBoundingClientRect(),area=e.closest('.t-table__content')
      return {edge:box.right,overflow:area?area.scrollWidth-area.clientWidth:0}
    })
    console.log(width,setup)
    assert.ok(setup.edge<=width && setup.overflow<=1)
    await open('变更货主')
    await source(2);await fill(5);await settle()
    const box=await el(dialog+' button').filter({hasText:'确认保存'}).boundingBox()
    assert.ok(box.y+box.height<=height-12,'Confirm button needs room at height '+height)
    await submit();await totals([20,15,35])
    await totals([8,12,20],'C100827')
    await open('出库');await source(2);await fill(1);await submit()
    await totals([20,14,34])
    await open('入库');await choose('福建石材厂','福建石材厂仓库');await fill(1);await submit()
    await totals([20,15,35])
    await reset()
  }
  await page.setViewportSize({width:1440,height:900})
  await page.goto(new URL('gallery.html',dir).href)
  for(const [i,key] of shots.entries()){
    await page.waitForFunction(name=>document.getElementById('image').src.endsWith(name+'.png'),key)
    assert.equal(await el('#image').getAttribute('alt'),await el('#name').textContent())
    assert.deepEqual(await el('#image').evaluate(async img=>{await img.decode();return [img.naturalWidth,img.naturalHeight]}),[1600,1000])
    if(i<shots.length-1) await page.keyboard.press('ArrowRight')
  }
  await el('.entry').click()
  await el('.stock-page').waitFor()
  assert.equal(page.url(),url)
  assert.deepEqual(errors,[])
  await writeFile(new URL('render.json',dir),JSON.stringify({browser:browser.version(),viewport:[1600,1000],otherViewports:sizes,pixelRatio:1,locale:'zh-CN',shots},null,2)+'\n')
  console.log('Preview checks passed')
}catch(e){
  console.log((await el('body').innerText()).slice(-450))
  throw e
}finally {await browser.close()}
