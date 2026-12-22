import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
const path=name=>fileURLToPath(new URL('./review/'+name,import.meta.url));
const browser=await chromium.launch({headless:true});
const errors=[];
try {
  const page=await browser.newPage({viewport:{width:1440,height:900},deviceScaleFactor:1,locale:'zh-CN'});
  page.setDefaultTimeout(3500);
  page.on('pageerror',e=>{ console.error(e.message);errors.push(e.message) });
  page.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,200))});
  await page.route(/^https?:/,route=>{errors.push(route.request().url());return route.abort()});
  const open=async()=>{
    if(page.url().endsWith('/index.html#01'))await page.reload();
    else await page.goto(new URL('./review/index.html#01',import.meta.url).href);
    await page.waitForTimeout(650);
  };
  const shot=name=>page.screenshot({path:path(name+'.png'),animations:'disabled'});
  const button=page.getByRole('button',{name:'确认登记收款',exact:true});
  const items=page.locator('.entry');
  const amount=i=>items.nth(i).locator('.entry-amount input');
  const time=i=>items.nth(i).locator('.t-date-picker input').first();
  const add=page.getByRole('button',{name:'增加款项'});
  const caption=page.locator('.batch-total');
  const choices=page.locator('.receipt-choice');
  const activate=async i=>{
    await choices.nth(i).click();
    await items.nth(i).waitFor({state:'visible'});
  };
  const visit=async n=>{
    await page.goto(new URL('./review/01-'+n+'.html',import.meta.url).href);
    await page.waitForTimeout(550);
  };
  if(process.argv.includes('--view')){
    await page.setViewportSize({width:1745,height:860});
    for(const n of [1,10]){
      await visit(n);
      await activate(n-1);
      await page.mouse.move(5,5);
      await shot('01-'+n);
      console.log('controls',n,await page.locator('.t-dialog').boundingBox(),await page.locator('.receipt-pane').evaluate(e=>[e.clientHeight,e.scrollHeight]));
    }
    assert.deepEqual(errors,[]);
  } else {
  await open();
  await shot('01');
  console.log('rows',await items.count(),'body',await page.locator('.receipt-body').boundingBox());
  assert.deepEqual(errors,[]);
  const toast=page.getByText('表单校验未通过，请检查标红字段',{exact:true});
  const option=async(i,name)=>{
    await activate(i);
    await items.nth(i).locator('.entry-name input').first().click();
    const target=page.locator('.t-select-option:visible').filter({hasText:name});
    await target.waitFor();
    return target;
  };
  const selectName=async(i,name)=>{
    const target=await option(i,name);
    await target.click();
    await target.waitFor({state:'hidden'});
  };
  const checkTime=async i=>{
    const value=await time(i).inputValue();
    const now=await page.evaluate(()=>new Date().toLocaleString('sv-SE').slice(0,16));
    assert.equal(value,now);
  };
  const remove=async i=>{
    await activate(i);
    await items.nth(i).getByRole('button',{name:/移除第/}).click();
  };
  const nameDisabled=async(i,name)=>{
    const target=await option(i,name);
    const disabled=await target.evaluate(e=>e.classList.contains('t-is-disabled'));
    await page.locator('.receipt-id').click();
    await target.waitFor({state:'hidden'});
    return disabled;
  };
  const checkBounds=async()=>{
    const box=await page.locator('.t-dialog').boundingBox();
    const {width,height}=page.viewportSize();
    const lower=height-box.y-box.height;
    assert(box.y>=47 && lower>=47 && box.x>=16 && box.x+box.width<=width-16,JSON.stringify(box));
    const tipsClear=await page.locator('.entry .t-form-item-tips:visible').evaluateAll(tips=>tips.every(tip=>{
      const next=tip.closest('.t-form__item')?.nextElementSibling;
      return !next || next.getBoundingClientRect().top>=tip.getBoundingClientRect().bottom;
    }));
    assert(tipsClear,'字段提示不应覆盖下一行');
    const footer=await button.boundingBox();
    assert(footer.y+footer.height<box.y+box.height);
    assert(await page.locator('.t-dialog__wrap').evaluate(e=>e.scrollHeight<=e.clientHeight+1));
    assert(await page.locator('.receipt-body').evaluate(e=>[e,...e.children].every(el=>el.scrollWidth<=el.clientWidth+1)));
    assert(await page.locator('.ledger, .receipt-pane, .entries, .receipt-editor, .entry[data-current=true]').evaluateAll(els=>els.every(e=>e.scrollWidth<=e.clientWidth+1)));
    assert.equal(await page.locator('.entry:visible').count(),1);
    assert.equal(await page.locator('.receipt-choice[aria-pressed=true]').count(),1);
    return [box.y,lower];
  };
  await checkBounds();
  assert.equal(await items.count(),2);
  await checkTime(0);
  await checkTime(1);
  await activate(0);
  const channel=(i,name)=>items.nth(i).getByRole('radio',{name,exact:true});
  const selectedChannel=i=>items.nth(i).getByRole('radio',{checked:true}).allTextContents();
  assert.deepEqual(await selectedChannel(0),['微信']);
  await channel(0,'现金').click();
  await channel(0,'现金').click();
  assert.deepEqual(await selectedChannel(0),['现金']);
  assert.match(await choices.first().innerText(),/现金/);
  await channel(0,'现金').press('ArrowLeft');
  assert.deepEqual(await selectedChannel(0),['支付宝']);
  await activate(1);
  assert.deepEqual(await selectedChannel(1),['银行转账']);
  await activate(0);
  assert.deepEqual(await selectedChannel(0),['支付宝']);
  await channel(0,'微信').click();
  assert.deepEqual(await selectedChannel(0),['微信']);
  console.log('标签单选、重复点击、键盘切换及分笔保留通过');
  await activate(1);
  await amount(1).fill('6860.01');
  await items.nth(1).getByText(/累计超收.*0.01/).waitFor();
  assert.equal(await toast.count(),0);
  await button.click();
  await toast.waitFor();
  await page.waitForTimeout(400);
  assert.equal(await toast.count(),1);
  await checkBounds();
  await shot('01-error');
  await amount(1).fill('6860.00');
  assert.equal(await page.locator('.entry-amount.t-is-error').count(),0);
  assert.match(await caption.innerText(),/¥ 0\.00/);
  await button.click();
  await page.getByText(/模拟登记成功.*9,860.00/).waitFor();
  console.log('超额一分、标准提示、恰好付清通过');
  await open();
  assert(await nameDisabled(1,'定金'));
  await selectName(0,'尾款');
  assert(!await nameDisabled(1,'定金'));
  assert(await nameDisabled(1,'尾款'));
  await selectName(1,'定金');
  await add.click();
  await checkTime(2);
  await add.click();
  await checkTime(3);
  assert.equal(await items.count(),4);
  assert(await add.isEnabled());
  await remove(0);
  assert(await add.isEnabled());
  assert(!await nameDisabled(1,'尾款'));
  await button.click();
  await toast.waitFor();
  assert.equal(await page.getByText('请选择收款渠道',{exact:true}).count(),2);
  assert.equal(await choices.locator('.issue').count(),2);
  assert.equal(await choices.nth(1).getAttribute('aria-pressed'),'true');
  assert(await items.nth(1).getByText('请选择收款渠道',{exact:true}).isVisible());
  console.log('款项互斥、上限、移除恢复、必填反馈通过');
  await open();
  await activate(0);
  const otherTime=await time(1).inputValue();
  await time(0).click();
  await page.locator('.t-date-picker__panel-container:visible').first().waitFor();
  await page.mouse.move(30,30);
  await time(0).fill('2026-12-15 09:26');
  assert.equal(await time(0).inputValue(),'2026-12-15 09:26');
  await time(0).press('Enter');
  await page.waitForTimeout(200);
  await page.locator('.receipt-id').click();
  assert.equal(await time(0).inputValue(),'2026-12-15 09:26');
  assert.equal(await time(1).inputValue(),otherTime);
  const note=page.locator('.receipt-editor textarea');
  assert.equal(await page.locator('.extra-label').count(),0);
  const ledgerBox=await page.locator('.ledger').boundingBox();
  const noteBox=await note.boundingBox();
  assert(Math.abs(noteBox.x-ledgerBox.x)<=1 && Math.abs(noteBox.width-ledgerBox.width)<=2);
  await note.fill('款'.repeat(201));
  assert.equal((await note.inputValue()).length,200);
  console.log('时间分笔编辑、备注上限通过');
  const files=page.locator('.entry[data-current=true] input[type=file]').first();
  const proofRows=page.locator('.entry[data-current=true] .proof-row');
  const portrait=Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="720" height="1260" viewBox="0 0 720 1260">
    <rect width="720" height="1260" fill="#f3f5fa"/><rect x="40" y="54" width="640" height="1152" rx="16" fill="white"/>
    <g font-family="sans-serif" fill="#213047" text-anchor="middle">
    <text x="360" y="180" font-size="38">收款凭证示例</text><text x="360" y="315" font-size="64">¥ 3,000.00</text>
    <path d="M95 400H625M95 990H625" stroke="#ccd4dc" stroke-width="2"/>
    <g font-size="30" text-anchor="start"><text x="96" y="520">订单号</text><text x="96" y="620">收款渠道</text><text x="96" y="720">款项名称</text></g>
    <g font-size="30" text-anchor="end"><text x="624" y="520">XS202612180086</text><text x="624" y="620">微信</text><text x="624" y="720">定金</text></g>
    <text x="360" y="1100" font-size="28" fill="#667385">模拟数据，仅供预览</text></g></svg>`);
  const payload=[
    {name:'微信收款凭证.svg',mimeType:'image/svg+xml',buffer:portrait},
    {name:'门店收款记录.txt',mimeType:'text/plain',buffer:Buffer.from('本地收款附件测试')},
    {name:'订单收款明细.csv',mimeType:'text/csv',buffer:Buffer.from('订单号,金额\nXS202612180086,3000')},
    {name:'收款登记单据明细及其他经办人说明-XS202612180086-20261218-备注.txt',mimeType:'text/plain',buffer:Buffer.from('展示长文件名')},
    ...['门店回执.png','转账凭证.png'].map(name=>({name,mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64')}))
  ];
  await note.fill('');
  await page.setViewportSize({width:1745,height:860});
  await files.setInputFiles(payload.slice(0,2));
  await page.waitForTimeout(300);
  console.log('混合清单',await proofRows.allTextContents());
  await proofRows.nth(1).waitFor();
  assert.equal(await items.first().locator('.channel-tags .t-tag--check[role=radio]').count(),4);
  assert.equal((await items.first().getByRole('button',{name:/移除第/}).innerText()).trim(),'');
  await add.click();
  await activate(0);
  await page.mouse.move(5,5);
  await page.waitForTimeout(300);
  await shot('01-files');
  const download=page.waitForEvent('download');
  await proofRows.nth(1).getByText('门店收款记录.txt').click();
  const saved=await download;
  assert.equal(saved.suggestedFilename(),'门店收款记录.txt');
  assert.deepEqual(await readFile(await saved.path()),payload[1].buffer);
  const modal=page.locator('.zdm-media-preview');
  const previewImage=modal.locator('img');
  const clickImage=async()=>{
    await proofRows.first().getByText('微信收款凭证.svg').click();
    await previewImage.waitFor();
    await previewImage.evaluate(img=>img.decode());
    await page.waitForTimeout(320);
    assert.equal(await page.locator('.t-image-viewer:visible').count(),0);
    assert.equal(await modal.locator('.t-dialog__footer:visible').count(),0);
    const rect=await modal.boundingBox();
    assert(rect.width<=961 && rect.y>=47 && rect.y+rect.height<=page.viewportSize().height-47);
    assert(await modal.evaluate(el=>el.scrollHeight<=el.clientHeight+1));
  };
  const checkClosed=async()=>{
    await modal.waitFor({state:'hidden'});
    await button.waitFor();
    assert.equal(await proofRows.count(),2);
    assert.equal(await amount(0).inputValue(),'3000.00');
  };
  await clickImage();
  await previewImage.click();
  assert(await modal.isVisible());
  await page.mouse.move(1,1);
  await shot('01-preview');
  await page.keyboard.press('Escape');
  await checkClosed();
  await clickImage();
  await modal.locator('.t-dialog__close').click();
  await checkClosed();
  await page.setViewportSize({width:1280,height:630});
  await clickImage();
  await page.mouse.click(15,15);
  await checkClosed();
  await page.setViewportSize({width:1440,height:900});
  await remove(2);
  await activate(0);
  await note.fill('款'.repeat(200));
  await files.setInputFiles(payload.slice(2,5));
  await page.getByText(/已选 5 \/ 5 个/).waitFor();
  assert.equal(await proofRows.count(),5);
  assert(await items.first().getByRole('button',{name:'上传凭证'}).isDisabled());
  await files.setInputFiles(payload[5]);
  await page.waitForTimeout(250);
  assert.equal(await proofRows.count(),5);
  await checkBounds();
  await activate(1);
  assert.equal(await proofRows.count(),0);
  await files.setInputFiles(payload[5]);
  await page.getByText(/已选 1 \/ 5 个/).waitFor();
  assert.equal(await choices.nth(0).locator('.attached').innerText(),'5 个');
  await activate(0);
  assert.equal(await proofRows.count(),5);
  await proofRows.first().getByRole('button',{name:/移除附件/}).click();
  assert.equal(await proofRows.count(),4);
  assert.equal(await modal.count(),0);
  await remove(0);
  assert.equal(await items.count(),1);
  assert.equal(await proofRows.count(),1);
  assert.match(await proofRows.first().innerText(),/转账凭证.png/);
  assert.equal(await amount(0).inputValue(),'2000.00');
  assert.equal((await note.inputValue()).length,200);
  await add.click();
  assert.equal(await proofRows.count(),0);
  await checkBounds();
  console.log('图片与文件混传、下载、标准弹窗三种关闭、5 个上限、逐笔归属通过');
  await page.getByRole('button',{name:'取消',exact:true}).click();
  const other=page.locator('.order-card').nth(1);
  await other.getByRole('button',{name:'操作'}).click();
  await page.getByText('登记收款',{exact:true}).filter({visible:true}).last().click();
  await page.getByText(/青云里/).waitFor();
  await checkTime(0);
  assert.equal(await items.count(),1);
  assert.equal(await note.inputValue(),'');
  await page.getByText('查看明细').click();
  const details=page.locator('.goods-popup');
  await details.waitFor();
  assert.equal(await details.locator(':scope>div').count(),14);
  assert(await details.evaluate(el=>el.scrollHeight>el.clientHeight));
  await page.waitForTimeout(350);
  const leftPanel=await page.locator('.order-sums').boundingBox();
  assert((await details.boundingBox()).x>=leftPanel.x+leftPanel.width);
  await shot('01-goods');
  console.log('长商品清单通过');
  await page.setViewportSize({width:1745,height:860});
  await visit(1);
  await checkBounds();
  await shot('01-1');
  const geometry=()=>page.locator('.t-dialog, .entry[data-current=true] .entry-amount input, .entry[data-current=true] .t-date-picker input, .entry[data-current=true] .entry-name input').evaluateAll(els=>els.map(e=>{
    const b=e.getBoundingClientRect();return [b.x,b.y,b.width,b.height].map(Math.round);
  }));
  const single=await geometry();
  for(let i=1;i<10;i++){
    await add.click();
    assert.deepEqual(await geometry(),single);
    assert.equal(await choices.nth(i).getAttribute('aria-pressed'),'true');
    await checkBounds();
  }
  assert(await add.isDisabled());
  await button.click();
  await toast.waitFor();
  assert.equal(await choices.nth(1).getAttribute('aria-pressed'),'true');
  assert.equal(await choices.locator('.issue').count(),9);
  await remove(2);
  assert(await add.isEnabled());
  await add.click();
  assert(await add.isDisabled());
  console.log('连续新增 1 至 10 笔，位置一致，首错自动定位，移除后恢复可新增');
  for(const [width,height] of [[1745,860],[1440,900],[1366,768],[1280,630]]){
    await page.setViewportSize({width,height});
    await open();
    await checkBounds();
    await add.click();
    await checkBounds();
    await selectName(2,'尾款');
    await add.click();
    await selectName(3,'全款');
    await page.mouse.move(5,5);
    await page.waitForTimeout(300);
    assert.equal(await items.count(),4);
    const margins=await checkBounds();
    assert(await page.locator('.entries').evaluate(e=>e.scrollWidth<=e.clientWidth+1));
    if(width===1745){
      assert(await page.locator('.receipt-editor').evaluate(e=>e.scrollHeight<=e.clientHeight+1));
      await shot('01-four');
    }
    await button.click();
    await toast.waitFor();
    await checkBounds();
    await files.setInputFiles(payload.slice(0,5));
    await page.getByText(/已选 5 \/ 5 个/).waitFor();
    await note.fill('款'.repeat(200));
    await checkBounds();
    await visit(10);
    assert.equal(await items.count(),10);
    assert(await add.isDisabled());
    assert.match(await caption.innerText(),/8,700.00/);
    assert.match(await caption.innerText(),/1,160.00/);
    assert.equal(await choices.last().getAttribute('aria-pressed'),'true');
    assert(await choices.last().evaluate(e=>{
      const parent=e.parentElement.getBoundingClientRect(), box=e.getBoundingClientRect();
      return box.top>=parent.top && box.bottom<=parent.bottom;
    }),'第十笔应在列表内可见');
    await page.mouse.move(5,5);
    const ten=await checkBounds();
    assert.deepEqual(ten,margins);
    if(width===1745){
      assert.deepEqual(await geometry(),single);
      await shot('01-10');
    }
    await activate(0);
    await amount(0).fill('4160.01');
    await activate(9);
    await button.click();
    await toast.waitFor();
    assert.equal(await choices.first().getAttribute('aria-pressed'),'true');
    await items.first().getByText(/累计超收.*0.01/).waitFor();
    await checkBounds();
    await amount(0).fill('4160.00');
    await activate(9);
    await files.setInputFiles(payload.slice(0,5));
    await items.last().getByText(/已选 5 \/ 5 个/).waitFor();
    await note.fill('款'.repeat(200));
    await checkBounds();
    await button.click();
    await page.getByText(/模拟登记成功.*10 笔.*9,860.00/).waitFor();
    console.log(width,height,'四笔及十笔上下留白',ten,'十笔满额、首错、5 个附件、200 字通过');
  }
  assert.deepEqual(errors,[]);
  }
} finally {await browser.close()}
