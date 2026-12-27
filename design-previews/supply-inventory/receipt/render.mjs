// Only render the standalone design asset. Do not connect to application services.
import { chromium } from 'playwright'
import { writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'

const dir=new URL('./review/',import.meta.url)
const index=new URL('index.html',dir).href
const desktop={width:1745,height:860}
const browser=await chromium.launch({headless:true})
const context=await browser.newContext({viewport:desktop,deviceScaleFactor:1,locale:'zh-CN',reducedMotion:'reduce'})
const errors=[],shots={}
await context.route(/^https?:/,route=>{errors.push(route.request().url());return route.abort()})
await context.addInitScript(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.copied=text}}}))
const page=await context.newPage()
page.on('pageerror',e=>{errors.push(e.message);console.error(e.stack?.slice(0,340))})
page.on('console',m=>{if(m.type()==='error'){errors.push(m.text());console.error(m.text().slice(0,205))}})
page.setDefaultTimeout(3800)
const el=s=>page.locator(s)
const dialog=el('.receipt-dialog:visible')
const open=async(hash='finished')=>{
  await page.goto(index+'#'+hash)
  await dialog.waitFor()
  await page.waitForFunction(()=>!!document.querySelector('.receipt-product img')?.complete)
}
async function settle(){
  await page.mouse.move(4,4)
  await page.evaluate(async()=>{await document.fonts.ready;await Promise.all(Array.from(document.images).map(i=>i.decode()))})
  await page.waitForTimeout(325)
}
async function shot(name){
  await settle()
  await page.waitForFunction(()=>!document.querySelector(".t-message"))
  const bounds=await dialog.boundingBox()
  const {width,height}=page.viewportSize()
  const body=await dialog.locator('.t-dialog__body').evaluate(e=>[e.clientWidth,e.scrollWidth,e.clientHeight,e.scrollHeight])
  console.log(name,JSON.stringify([bounds.width,bounds.height,body]))
  assert.ok(bounds.y>=0 && bounds.y+bounds.height<=height && bounds.x>=0 && bounds.x+bounds.width<=width)
  assert.ok(body[0]>=body[1])
  await page.screenshot({path:fileURLToPath(new URL(name+'.png',dir)),animations:'disabled'})
  shots[name]={width,height}
}
const clickText=async (area,text)=>area.getByText(text,{exact:true}).click()
const pick=async (name,text)=>{
  await dialog.locator('input[placeholder="请选择'+name+'"]').click()
  await clickText(el('.t-select__list:visible'),text)
}
const choosePurchase=state=>clickText(dialog.locator('[data-purchase]'),state)
const place=val=>clickText(dialog.locator('[data-place]'),val)
const quantity=dialog.locator('input[placeholder="请输入入库数量"]')
const street=dialog.locator('input[placeholder="请输入详细地址"]')
const submit=()=>clickText(dialog,'确认保存')
const cancel=async()=>{await clickText(dialog,'取消');await dialog.waitFor({state:'hidden'})}
const selectRegion=async names=>{
  await dialog.locator('input[placeholder="请选择省市区"]').click()
  for(const name of names) await page.getByText(name,{exact:true}).last().click()
}
const validAddress=async text=>{
  const address=dialog.locator('[data-address]')
  assert.ok((await address.innerText()).includes(text))
  assert.equal(await street.count(),0)
}
const confirm=async()=>{
  await submit()
  await dialog.waitFor({state:'hidden'})
  await el('[data-last]').waitFor()
}
const expectTotal=async (id,total)=>assert.equal(await el('[data-total="'+id+'"]').innerText(),String(total))
const again=async id=>{
  await el('[data-open="'+id+'"]').click()
  await dialog.waitFor()
}
const parts='P200406',table='C100826'
const who=dialog.locator('[data-provider] input')
const organisation=dialog.locator('[data-organisation] input')
const tabs=el('[data-directories]:visible').last()
const menu=el('.t-select__list:visible').last()
const choices=()=>menu.locator('.organisation-row > span:first-child').allTextContents()
async function checkTab(name){
  await tabs.waitFor()
  assert.deepEqual(await tabs.getByRole('tab').allTextContents(),['供应商','租户'])
  assert.equal(await tabs.getByRole('tab',{selected:true}).innerText(),name)
}
async function switchTab(name){
  await tabs.getByRole('tab',{name,exact:true}).click()
  await checkTab(name)
}
async function selectUnit(input,tab,name){
  await input.click()
  await tabs.waitFor()
  if(await tabs.getByRole('tab',{selected:true}).innerText()!==tab) await switchTab(tab)
  await clickText(menu,name)
  await tabs.waitFor({state:'hidden'})
  assert.ok((await input.inputValue()).includes(name))
}
const note=dialog.locator('textarea[placeholder="请输入备注"]')
const counter=dialog.locator('.t-textarea__limit')
async function assertBlank(){
  for(const group of ['[data-purchase]','[data-place]']){
    assert.equal(await dialog.locator(group).count(),1)
    assert.equal(await dialog.locator(group+' input:checked').count(),0)
    assert.equal(await dialog.locator(group+' .t-is-checked').count(),0)
  }
  assert.equal(await dialog.locator('#purchase-warning,[data-provider],[data-organisation],[data-address],[data-region]').count(),0)
  assert.equal(await dialog.locator('input[placeholder="请先选择存放位置"]').isDisabled(),true)
}
async function reviewDefaults(){
  await page.setViewportSize({width:1184,height:860})
  for (const [kind,id] of [['finished',table],['parts',parts]]){
    await open(kind)
    await assertBlank()
    assert.equal(await dialog.locator('.t-form-item__quantity .t-input').innerText(),'')
    assert.ok((await dialog.locator('.receipt-total').innerText()).endsWith(kind==='finished'?'张':'套'))
    await open(kind+'/manual')
    await assertBlank()
    if(kind==='finished')await shot('fresh')
    await choosePurchase('未购买')
    assert.equal(await who.inputValue(),'')
    assert.equal(await dialog.locator('[data-place] input:checked').count(),0)
    await place('供应商')
    await selectUnit(organisation,'租户','森木家具')
    assert.equal(await who.inputValue(),'')
    if(kind==='finished')await shot('provider-spacing')
    const spacing=await dialog.evaluate(root=>{
      const rect=selector=>root.querySelector(selector).getBoundingClientRect()
      const previous=rect('#purchase-warning')
      const provider=rect('.t-form-item__provider .t-input')
      const next=rect('.t-form-item__place')
      const radio=rect('[data-place] .t-radio__input')
      return {above:provider.top-previous.bottom,below:next.top-provider.bottom,
        rowHeight:next.height,radioHeight:radio.height,inset:radio.top-next.top}
    })
    console.log(kind,'provider spacing',JSON.stringify(spacing))
    assert.equal(spacing.above,24)
    assert.equal(spacing.below,24)
    await cancel()
    await again(id)
    await assertBlank()
  }
}
async function reviewNotes(){
  await page.setViewportSize({width:1184,height:860})
  await open('finished/manual')
  await assertBlank()
  await choosePurchase('未购买')
  await selectUnit(who,'供应商','福建石材厂')
  await place('供应商')
  await pick('货物存放地','其他')
  await shot('manual')
  const measure=()=>dialog.evaluate(root=>{
    const names=['purchase','provider','place','site','regionCode','street','quantity','note']
    const rows=names.map(key=>root.querySelector('.t-form-item__'+key).getBoundingClientRect())
    return {gaps:rows.slice(1).map((row,i)=>row.top-rows[i].bottom),tops:rows.map(row=>row.top)}
  })
  const before=await measure()
  assert.deepEqual(before.gaps,Array(7).fill(24))
  await submit()
  await dialog.getByText('请选择省市区',{exact:true}).waitFor()
  await dialog.getByText('请输入详细地址',{exact:true}).waitFor()
  assert.deepEqual(await measure(),before)
  const lengthSample='货物已由供货方单独预留，待收货时核实数量和外包装。'.repeat(9).slice(0,200)
  assert.equal(lengthSample.length,200)
  for(const [route,width,height] of [['finished/supplier-other',1184,860],['parts/tenant-other',1280,720]]){
    await page.setViewportSize({width,height})
    await open(route)
    await settle()
    assert.equal(await note.getAttribute('maxlength'),'200')
    assert.equal(await counter.textContent(),'0/200')
    const startHeight=(await note.boundingBox()).height
    await note.focus()
    await page.keyboard.insertText(lengthSample+'多余内容')
    await note.press('End')
    await note.press('x')
    await settle()
    assert.equal(await note.inputValue(),lengthSample)
    assert.equal(await counter.textContent(),'200/200')
    const dimensions=await dialog.evaluate(root=>{
      const area=root.querySelector('textarea')
      const a=area.getBoundingClientRect(), c=root.querySelector('.t-textarea__limit').getBoundingClientRect()
      const body=root.querySelector('.t-dialog__body'), footer=root.querySelector('.t-dialog__footer')
      return {height:a.height,overflow:area.scrollHeight-area.clientHeight,resize:getComputedStyle(area).resize,
        countFits:c.top>=a.bottom-parseFloat(getComputedStyle(area).paddingBottom)&&c.bottom<=a.bottom&&c.right<=a.right,
        footerFits:footer.getBoundingClientRect().bottom<=innerHeight,
        noHorizontalScroll:body.scrollWidth<=body.clientWidth}
    })
    assert.ok(dimensions.height>startHeight && dimensions.overflow<=1 && dimensions.resize==='none'
      && dimensions.countFits && dimensions.footerFits && dimensions.noHorizontalScroll,JSON.stringify(dimensions))
    await note.fill('')
    await settle()
    assert.equal(await counter.textContent(),'0/200')
    assert.equal((await note.boundingBox()).height,startHeight)
    await cancel()
  }
  console.log('OK: seven 24px gaps, address feedback, 200-character limit, grow/shrink, count and footer')
}
async function reviewFieldSpacing(){
  await page.setViewportSize({width:1184,height:860})
  await open('finished/unpaid-warehouse')
  await shot('unpaid-warehouse')
  await validAddress('锦程物流园')
  const readLayout=()=>dialog.evaluate(root=>{
    const field=name=>root.querySelector('.t-form-item__'+name).getBoundingClientRect()
    const text=selector=>{
      const style=getComputedStyle(root.querySelector(selector))
      return [style.fontSize,style.lineHeight,style.fontWeight,style.color]
    }
    const rowNames=['purchase','provider','place','site','quantity','note']
    return {
      tops:rowNames.map(key=>field(key).top),
      gaps:rowNames.slice(1).map((key,i)=>field(key).top-field(rowNames[i]).bottom),
      warning:text('#purchase-warning span'),
      icon:text('#purchase-warning svg'),
      location:text('[data-address] span'),
      secondary:text('.sku-code'),
      feedback:[['provider','place'],['quantity','note']].map(([name,next])=>{
        const tip=root.querySelector('.t-form-item__'+name+' .t-form-item-tips')
        return tip ? field(next).top-tip.getBoundingClientRect().bottom : null
      }),
    }
  })
  const normal=await readLayout()
  assert.deepEqual(normal.warning.slice(0,3),['12px','20px','400'])
  assert.deepEqual(normal.location,normal.secondary)
  assert.deepEqual(normal.gaps,Array(5).fill(24))
  assert.notEqual(normal.icon[3],normal.location[3])
  assert.notEqual(normal.warning[3],normal.location[3])
  await submit()
  await dialog.getByText('请选择供货方',{exact:true}).waitFor()
  const invalid=await readLayout()
  assert.deepEqual(invalid.tops,normal.tops)
  assert.ok(invalid.feedback.every(gap=>gap!==null&&gap>=0))
  console.log('OK: 24px field spacing, warning, address and stable validation rows')
}
async function reviewProviderChoice(){
  await page.setViewportSize({width:1184,height:860})
  await open()
  await dialog.getByText('装点猫购买',{exact:true}).waitFor()
  assert.equal(await dialog.getByText('装点猫是否已购买',{exact:true}).count(),0)
  const typography=await dialog.locator('.sku-code').evaluate(el=>{
    const c=getComputedStyle(el)
    return [c.fontSize,c.lineHeight,c.fontWeight,getComputedStyle(el.parentElement.querySelector('strong')).fontSize]
  })
  assert.deepEqual(typography,['12px','20px','400','14px'])
  await dialog.locator('button[aria-label*="复制规格"]').click()
  assert.equal(await page.evaluate(()=>window.copied),'299661244026')
  await choosePurchase('未购买')
  const warning='装点猫尚未购买这批商品。请务必确认供货方已将本次入库的商品单独预留给装点猫，不再销售给其他客户，否则可能导致可售库存虚高。'
  assert.equal((await dialog.locator('#purchase-warning').innerText()).trim(),warning)
  assert.equal(await dialog.getByText('仅登记供货方已为装点猫单独预留的数量').count(),0)
  assert.deepEqual(await dialog.locator('[data-place] .t-radio').allTextContents(),['装点猫仓库','装点猫门店','供应商'])
  await shot('unpaid')
  await who.click()
  await checkTab('供应商')
  await shot('provider-options')
  assert.deepEqual(await choices(),['福建石材厂','泉州五金厂','安溪家具厂'])
  await switchTab('租户')
  assert.deepEqual(await choices(),['悦居家居','森木家具','南安石业','栖木生活'])
  await shot('tenant-options')
  for(const type of ['城市合伙人门店','成品现货供应商','大板供应商']){
    assert.ok((await menu.innerText()).includes(type))
  }
  await who.fill('悦居')
  await menu.getByText('悦居家居',{exact:true}).waitFor()
  assert.deepEqual(await choices(),['悦居家居'])
  await clickText(menu,'悦居家居')
  assert.equal(await who.inputValue(),'悦居家居（城市合伙人门店）')
  assert.equal(await dialog.locator('[data-place] .t-is-checked').count(),0)
  await place('供应商')
  assert.equal(await organisation.inputValue(),'悦居家居')
  assert.equal(await dialog.locator('input[placeholder="请选择门店"]').inputValue(),'')
  await pick('门店','泉州东海店')
  await validAddress('和景家居广场')
  await quantity.fill('5')
  await dialog.locator('.receipt-product').click()
  await shot('tenant-here')
  await organisation.click()
  await checkTab('租户')
  await shot('storage-options')
  await switchTab('供应商')
  await dialog.locator('.receipt-product').click()
  await tabs.waitFor({state:'hidden'})
  assert.equal(await organisation.inputValue(),'悦居家居')
  await validAddress('和景家居广场')
  await selectUnit(who,'租户','森木家具')
  assert.equal(await organisation.inputValue(),'森木家具')
  assert.equal(await dialog.locator('[data-address]').count(),0)
  await pick('货物存放地','南安成品仓')
  await validAddress('霞美镇')
  await shot('tenant-furniture')
  await selectUnit(who,'租户','南安石业')
  assert.equal(await organisation.inputValue(),'南安石业')
  await pick('货物存放地','水头一号仓')
  await validAddress('石材大道')
  await shot('tenant-slab')
  await selectUnit(organisation,'租户','悦居家居')
  await pick('门店','晋江万达店')
  await validAddress('梅岭街道')
  await shot('separate')
  await selectUnit(who,'供应商','福建石材厂')
  assert.equal(await organisation.inputValue(),'悦居家居')
  await validAddress('梅岭街道')
  await selectUnit(organisation,'供应商','福建石材厂')
  await pick('货物存放地','福建石材厂仓库')
  await validAddress('海禾石材园')
  await shot('supplier-here')
  await selectUnit(organisation,'供应商','泉州五金厂')
  assert.equal(await dialog.locator('[data-address]').count(),0)
  await pick('货物存放地','洛江配件库')
  await validAddress('洛江区')
  assert.equal(await who.inputValue(),'福建石材厂（供应商）')
  await shot('different-provider')
  await selectUnit(organisation,'供应商','福建石材厂')
  await pick('货物存放地','其他')
  await street.fill('旧地址')
  await selectUnit(who,'租户','悦居家居')
  assert.equal(await organisation.inputValue(),'悦居家居')
  assert.equal(await street.count(),0)
  await place('装点猫仓库')
  await pick('装点猫仓库','装点猫中心仓')
  assert.equal(await organisation.count(),0)
  await validAddress('晋江市')
  await selectUnit(who,'供应商','福建石材厂')
  await validAddress('晋江市')
  await place('供应商')
  await pick('货物存放地','福建石材厂仓库')
  await confirm()
  const receipt=await el('[data-last]').innerText()
  for(const word of ['福建石材厂（供应商）','供应商 / 福建石材厂 / 福建石材厂仓库','海禾石材园'])assert.ok(receipt.includes(word),receipt)
  assert.ok(!receipt.includes('同供货方'))
  console.log('OK: warning, tabs, search, copy ID, linked tenant subtypes, independent storage and submitted names')
  await page.setViewportSize(desktop)
  await page.reload()
}
async function scripts(){
  await open()
  assert.equal(await dialog.getByText('库存类型',{exact:true}).count(),0)
  assert.equal(await dialog.locator('[data-place] .t-radio').count(),3)
  assert.equal(await dialog.locator('.t-is-checked').count(),0)
  assert.equal(await dialog.locator('input[placeholder="请先选择存放位置"]').isDisabled(),true)
  await shot('empty')
  await submit()
  await dialog.getByText('请选择购买状态').waitFor()
  await dialog.getByText('请选择存放位置',{exact:true}).waitFor()
  await dialog.getByText('请输入入库数量',{exact:true}).waitFor()
  await shot('required')
  await cancel()
  await expectTotal(table,35)
  await again(table)
  await choosePurchase('已购买')
  await place('装点猫仓库')
  await pick('装点猫仓库','装点猫中心仓')
  await validAddress('晋江市')
  await quantity.fill('0')
  await submit()
  await dialog.getByText('请输入大于 0 的整数').waitFor()
  assert.equal(await dialog.locator('[data-after]').count(),0)
  await quantity.fill('3')
  await quantity.press('End')
  await quantity.press('a')
  await quantity.press('.')
  assert.equal(await quantity.inputValue(),'3')
  assert.equal(await dialog.locator('[data-after]').innerText(),'38')
  await dialog.locator('.receipt-product').click()
  await shot('warehouse')
  await place('装点猫门店')
  assert.equal(await dialog.locator('[data-address]').count(),0)
  await pick('装点猫门店','泉州旗舰店')
  await validAddress('云锦家居广场')
  await shot('store')
  await pick('装点猫门店','厦门湖里店')
  await validAddress('厦门市')
  await place('供应商')
  assert.equal(await dialog.locator('input[placeholder="请选择货物存放地"]').isDisabled(),true)
  await submit()
  await dialog.getByText('请选择存放单位',{exact:true}).waitFor()
  await selectUnit(organisation,'租户','悦居家居')
  await pick('门店','泉州东海店')
  await validAddress('和景家居广场')
  await shot('tenant')
  await selectUnit(organisation,'租户','栖木生活')
  assert.equal(await dialog.locator('[data-address]').count(),0)
  await pick('门店','福州鼓楼店')
  await validAddress('福州市')
  await pick('门店','其他')
  assert.equal(await dialog.locator('[data-address]').count(),0)
  await submit()
  await dialog.getByText('请选择省市区',{exact:true}).waitFor()
  await dialog.getByText('请输入详细地址',{exact:true}).waitFor()
  await selectRegion(['福建省','福州市','鼓楼区'])
  await street.fill('光华路 12 号')
  await place('装点猫门店')
  await place('供应商')
  assert.equal(await street.count(),0)
  assert.equal(await dialog.locator('input[placeholder="请选择货物存放地"]').isDisabled(),true)
  await selectUnit(organisation,'供应商','福建石材厂')
  await pick('货物存放地','福建石材厂仓库')
  await validAddress('海禾石材园')
  const lines='已买入，暂存厂内。\n发货前请核对桌面尺寸。'
  await note.fill(lines)
  assert.equal(await counter.textContent(),lines.length+'/200')
  await dialog.locator('.receipt-product').click()
  await shot('supplier')
  await selectUnit(organisation,'供应商','泉州五金厂')
  assert.equal(await dialog.locator('[data-address]').count(),0)
  await pick('货物存放地','其他')
  assert.equal(await street.inputValue(),'')
  await selectUnit(organisation,'供应商','福建石材厂')
  assert.equal(await street.count(),0)
  await pick('货物存放地','福建石材厂仓库')
  await confirm()
  await expectTotal(table,38)
  const saved=await el('[data-last]').innerText()
  assert.ok(saved.includes('已购买') && saved.includes('福建石材厂仓库') && saved.includes('海禾石材园'))
  assert.equal(await el('[data-last] .last-note').innerText(),'备注 · '+lines)
  assert.ok(!saved.includes('光华路') && !saved.includes('供货方'))
  await again(table)
  assert.equal(await dialog.locator('[data-before]').innerText(),'38')
  assert.equal(await quantity.inputValue(),'')
  await cancel()
  console.log('OK: three location choices, dependent reset, validation, purchased goods at supplier')
  await el('.side-nav').getByText('配件库存管理',{exact:true}).click()
  await dialog.waitFor()
  await dialog.getByText('岩板餐桌底座',{exact:true}).waitFor()
  await choosePurchase('未购买')
  await place('供应商')
  await selectUnit(organisation,'租户','悦居家居')
  await pick('门店','其他')
  await selectRegion(['福建省','泉州市','丰泽区'])
  await street.fill('东海街道海棠路 18 号悦居展厅 1 层')
  await quantity.fill('10')
  await submit()
  await dialog.getByText('请选择供货方',{exact:true}).waitFor()
  await selectUnit(who,'供应商','泉州五金厂')
  await choosePurchase('已购买')
  assert.equal(await dialog.locator('#purchase-warning').count(),0)
  assert.equal(await dialog.locator('input[placeholder="请选择供货方"]').count(),0)
  await choosePurchase('未购买')
  assert.equal(await dialog.locator('input[placeholder="请选择供货方"]').inputValue(),'')
  await selectUnit(who,'供应商','泉州五金厂')
  await shot('tenant-other')
  await page.setViewportSize({width:1280,height:720})
  await shot('manual-compact')
  assert.equal(await dialog.locator('[data-after]').innerText(),'90')
  await confirm()
  await expectTotal(parts,90)
  const manual=await el('[data-last]').innerText()
  for(const bit of ['未购买','泉州五金厂','悦居家居','福建省泉州市丰泽区','海棠路 18 号','10 套']) assert.ok(manual.includes(bit))
  await el('[data-scenario="supplier-other"]').click()
  await dialog.waitFor()
  await page.setViewportSize({width:1107,height:766})
  await shot('supplier-other')
  await selectRegion(['福建省','厦门市','湖里区'])
  await street.fill('金山街道 56 号厂房')
  await confirm()
  await expectTotal(parts,100)
  assert.ok((await el('[data-last]').innerText()).includes('福建省厦门市湖里区金山街道 56 号厂房'))
  await clickText(el('.receipt-review header'),'重置体验')
  await expectTotal(parts,80)
  await el('.side-nav').getByText('成品现货库存管理',{exact:true}).click()
  await dialog.waitFor()
  await cancel()
  await expectTotal(table,35)
  console.log('OK: accessories, independent providers, hand-entered addresses, quantity and reset')
  for (const [width,height] of [[960,800],[1107,766],[1184,860],[1366,768],[1745,860],[1280,720]]){
    await page.setViewportSize({width,height})
    for(const sample of ['finished/supplier-here','parts/tenant-here','finished/tenant-furniture','parts/tenant-slab','finished/separate','finished/store','parts/warehouse','finished/tenant','parts/tenant-other','finished/supplier-other','finished/supplier']){
      await open(sample)
      await settle()
      const stats=await dialog.evaluate(node=>{
        const body=node.querySelector('.t-dialog__body')
        const controls=[...node.querySelectorAll('input, textarea, .t-textarea__limit')].filter(e=>e.offsetWidth)
        const fields=[...node.querySelectorAll('.t-form__item')].map(e=>e.getBoundingClientRect())
        const gaps=fields.slice(1).map((r,i)=>r.top===fields[i].top?null:r.top-fields[i].bottom).filter(x=>x!==null)
        return {gaps,page:document.documentElement.scrollWidth-innerWidth,body:body.scrollWidth-body.clientWidth,
          vertical:body.scrollHeight-body.clientHeight,bounds:controls.every(e=>{
            const r=e.getBoundingClientRect(),b=body.getBoundingClientRect()
            return r.top>=b.top-1 && r.bottom<=b.bottom+1 && r.left>=b.left-1 && r.right<=b.right+1
          })}
      })
      assert.ok(stats.gaps.length>0&&stats.gaps.every(px=>Math.abs(px-24)<0.5),JSON.stringify({width,sample,stats}))
      assert.ok(stats.page<=0&&stats.body<=0&&stats.vertical===0&&stats.bounds,JSON.stringify({width,sample,stats}))
      assert.equal(await dialog.locator('[data-after]').count(),1)
      assert.equal(await street.count(),sample.endsWith('other')?1:0)
    }
  }
  assert.deepEqual(errors,[])
  console.log('OK: independent links, screen fit and zero external requests')
}
try {
  await reviewDefaults()
  await reviewNotes()
  await reviewFieldSpacing()
  await reviewProviderChoice()
  await scripts()
  const report={entry:'index.html',baseline:'850cf515',browser:browser.version(),dpr:1,locale:'zh-CN',shots}
  await writeFile(new URL('render.json',dir),JSON.stringify(report,null,2)+'\n')
} finally { await browser.close() }
