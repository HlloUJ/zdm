// Render only this task's isolated file. No connection to a running application.
import { chromium } from 'playwright'
import { writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'

const dir=new URL('./review/',import.meta.url)
const url=new URL('index.html',dir).href
const browser=await chromium.launch({headless:true})
const context=await browser.newContext({viewport:{width:1758,height:866},deviceScaleFactor:1,locale:'zh-CN',reducedMotion:'reduce'})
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
const source=i=>el(dialog+' .source-choice').nth(i).click()
const choose=async (owner,warehouse)=>{
  await click('.choose-owner',owner)
  await click('.choose-site',warehouse)
}

const finished='成品现货库存管理',parts='配件库存管理'
async function selected(label){
  await el('.list-filters h1').getByText(label,{exact:true}).waitFor()
  await el('.side-nav .t-menu__item.t-is-active').getByText(label,{exact:true}).waitFor()
  assert.equal(await el('.list-filters .t-radio-group,.stock-page .t-tabs').count(),0)
}
async function menu(label){
  await click('.side-nav',label)
  await selected(label)
}
const number=async(id,n)=>assert.equal(await el('[data-total="'+id+'"]').innerText(),String(n))
const search=text=>el('.stock-lookup input').fill(text)
const ready=async()=>{
  await page.goto(url)
  await el('[data-total="'+first+'"]').waitFor()
  await settle()
}
async function layout(label){
  await selected(label)
  const n=label===finished?5:3
  const stats=await page.evaluate(()=>{
    const body=document.querySelector('.stock-page')
    const head=[...body.querySelectorAll('thead tr:first-child th')]
    const tr=[...body.querySelectorAll('tbody tr')].filter(row=>row.querySelector('[data-actions]'))
    const left=node=>{const r=document.createRange();r.selectNodeContents(node);return r.getBoundingClientRect().left}
    const header=head.map(node=>left(node))
    const rows=tr.map(row=>{
      const cells=Array.from(row.querySelectorAll('td'))
      return [cells[0].querySelector('img').getBoundingClientRect().left, left(cells[1]),
        left(cells[2].querySelector('[data-total]')), left(cells[3].querySelector('a'))]
    })
    const area=body.querySelector('.t-table__content')
    return {header,rows,over:area.scrollWidth-area.clientWidth,
      weights:[...body.querySelectorAll('[data-total]')].map(span=>getComputedStyle(span).fontWeight)}
  })
  console.log('width',page.viewportSize().width,'head',stats.header,'row',stats.rows[0],stats.over)
  assert.deepEqual(await el('.stock-page thead th').allInnerTexts(),['商品信息','销售规格','库存合计','操作'])
  assert.equal(stats.over,0)
  assert.equal(stats.rows.length,n)
  for(const row of stats.rows) row.forEach((v,i)=>assert.ok(Math.abs(v-stats.header[i])<=2,'Column '+i+' misaligned'))
  assert.ok(stats.weights.every(w=>Number(w)===400))
  assert.ok((await el('[data-total]').allInnerTexts()).every(n=>/^\d+$/.test(n)))
  assert.equal(await el('.stock-page [aria-expanded],.stock-page [data-stock],.stock-page .stock-breakdown').count(),0)
  assert.equal(await el('.stock-page').getByText('变更货主',{exact:true}).count(),0)
  assert.equal(await el('[data-actions] .t-is-disabled').filter({hasText:'详情'}).count(),n)
  assert.ok((await el('[data-total]').evaluateAll(els=>els.map(e=>e.dataset.total))).every(id=>id[0]===(label===finished?'C':'P')))
}
const sizes=[[1600,1000],[1366,768],[1280,720],[960,800]]
try{
  await ready()
  await shot('list-finished')
  await layout(finished)
  await menu(parts)
  await shot('list-parts')
  await layout(parts)
  await click('.side-nav','库存管理')
  await el('[data-menu-path="#parts"]').waitFor({state:'hidden'})
  await click('.side-nav','库存管理')
  await selected(parts)
  const leg='P200378'
  await search(leg)
  await number(leg,0)
  assert.equal(await el('[data-total]').count(),1)
  await open('入库',leg)
  await choose('装点猫','泉州五金厂仓库')
  await fill(5)
  await submit()
  await number(leg,5)
  await menu(finished)
  await number(first,35)
  assert.equal(await el('.stock-lookup input').inputValue(),'')
  await search('圆餐桌')
  assert.equal(await el('[data-total]').count(),2)
  await open('出库')
  await source(1)
  await fill(6)
  await el(dialog).getByText(/请减少数量/).waitFor()
  await fill(2)
  await submit()
  await number(first,33)
  await page.goBack()
  await selected(parts)
  assert.equal(await el('.stock-lookup input').inputValue(),leg)
  await number(leg,5)
  await page.goForward()
  await selected(finished)
  await number(first,33)
  assert.equal(await el('.stock-lookup input').inputValue(),'圆餐桌')
  await search('配件')
  await click('.stock-page','清空搜索')
  await layout(finished)
  await menu(parts)
  await number(leg,5)
  await click('.sample-tools','重置体验')
  await click('.t-dialog:visible','确认重置')
  await number(leg,0)
  await layout(parts)
  await menu(finished)
  await number(first,35)
  await page.goto(url+'#parts')
  await page.reload()
  await selected(parts)
  for(const [width,height] of sizes) {
    await page.setViewportSize({width,height})
    await ready()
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
  await writeFile(new URL('list-render.json',dir),JSON.stringify({browser:browser.version(),viewport:[1758,866],otherViewports:sizes,dpr:1,locale:'zh-CN',shots},null,2)+'\n')
  console.log('OK: headings, all rows, numeric values, two menus, history navigation, separate searches, inbound, outbound, preservation, zero, reset and former preview')
} finally {await browser.close()}
