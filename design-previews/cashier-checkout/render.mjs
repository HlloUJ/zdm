import { chromium } from 'playwright';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
const review=new URL('./review/',import.meta.url);
const variant=process.argv.find(arg=>/^--(?:0[6-9]|10)$/.test(arg));
const plans=variant?[Number(variant.slice(2))]:[1,2,3,4,5,6,7,8,9,10];
async function checkDetails(page, width) {
  const list=page.locator('.goods .scrollable');
  const stats=page.locator('.goods .section-title>span');
  assert.match(await stats.innerText(),/8\s*款\s*·\s*13\s*件/);
  assert.equal(await stats.evaluate(el=>getComputedStyle(el).fontSize),'12px');
  assert.doesNotMatch(await page.locator('.checkout-foot').innerText(),/数量合计|13 件/);
  assert.match(await page.locator('.checkout-foot').innerText(),/28,960.00/);
  const expected=[['定制'],[],['手动添加'],['手动添加','定制']];
  for(const [idx,tags] of expected.entries()){
    const row=list.locator('.line').nth(idx);
    assert.deepEqual(await row.locator('.calculation .t-tag').allTextContents(),tags);
    assert.equal(await row.locator('.t-tag').count(),tags.length);
    assert.ok(await row.locator('.calculation').evaluate(el=>{
      const [amount,...labels]=Array.from(el.children,n=>n.getBoundingClientRect());
      return labels.every(tag=>tag.left>amount.right && Math.abs(tag.top-amount.top)<2);
    }));
  }
  assert.equal(await list.evaluate(el=>el.scrollWidth<=el.clientWidth),true);
  assert.equal(await list.locator('.item-name .one-line__value').nth(1).innerText(),'奶油色弧背餐椅');
  for(const [key,selector] of [['name','.item-name'],['note','.order-remark']]){
    const value=page.locator(selector+' .one-line__value').first();
    const full=await value.getAttribute('aria-label');
    const shown=await value.innerText();
    assert.ok(shown.endsWith('...') && full.startsWith(shown.slice(0,-3)),shown);
    if(key==='note')assert.ok(shown.startsWith('备注：'));
    assert.ok(await value.evaluate(el=>el.getClientRects().length===1 &&
      el.getBoundingClientRect().right<=el.closest('.one-line').getBoundingClientRect().right+0.5));
    await value.hover();
    const tip=page.locator('.checkout-tip:visible');
    await tip.waitFor();
    await page.waitForTimeout(300);
    assert.equal(await tip.innerText(),key==='note'?full.slice(3):full);
    const a=await value.boundingBox(), b=await tip.boundingBox();
    assert.ok(b.y>=a.y+a.height-1 && b.y+b.height<=page.viewportSize().height,JSON.stringify({key,a,b}));
    if(width===1745){
      const y=Math.floor(a.y-10);
      const x=Math.floor(a.x-14);
      const clip={x,y,width:Math.min(width-x,Math.ceil(Math.max(a.x+a.width,b.x+b.width)-x+26)),height:Math.min(page.viewportSize().height-y,Math.ceil(b.y+b.height-y+24))};
      await page.screenshot({path:fileURLToPath(new URL('08-'+key+'.png',review)),clip,animations:'disabled'});
    }
    await page.mouse.move(3,3);
    await tip.waitFor({state:'hidden'});
  }
}
async function checkRegionsAndPurchases(page, wait) {
  const tag=page.locator('.buyer .t-tag');
  const phone=page.locator('.buyer input').first();
  const button=page.locator('.detect');
  const region=page.locator('.fields .t-cascader').first();
  const menu=page.locator('.t-cascader__menu:visible');
  assert.equal(await tag.count(),0);
  await button.click();
  assert.equal(await tag.innerText(),'已购买3次');
  assert.ok(await tag.evaluate(el=>el.classList.contains('t-tag--primary')));
  await region.click();
  await menu.nth(2).waitFor();
  await page.mouse.move(3,3);
  await wait();
  assert.equal(await menu.first().getByText('广东省',{exact:true}).count(),1);
  assert.equal(await menu.first().getByText('浙江省',{exact:true}).count(),1);
  assert.ok((await menu.nth(2).innerText()).includes('顺德区'));
  const addressCard=await page.locator('.entry').boundingBox();
  const panel=await page.locator('.t-cascader__panel:visible').first().boundingBox();
  const bottom=Math.max(addressCard.y+addressCard.height, panel.y+panel.height+14);
  await page.screenshot({path:fileURLToPath(new URL('09-region.png',review)),clip:{...addressCard,height:bottom-addressCard.y},animations:'disabled'});
  for(const [level,label] of ['浙江省','杭州市','西湖区'].entries()){
    await menu.nth(level).getByText(label,{exact:true}).click();
  }
  await menu.first().waitFor({state:'hidden'});
  await wait();
  const selected=await region.evaluate(el=>[el.innerText,...Array.from(el.querySelectorAll('input'),n=>n.value+' '+n.placeholder)].join(' '));
  assert.match(selected,/浙江省.*杭州市.*西湖区/);
  assert.doesNotMatch(selected,/顺德区/);
  await phone.fill('1380000');
  assert.equal(await tag.count(),0);
  assert.ok(await button.isDisabled());
  for(const [tel,result] of [['13800006666','新客'],['13800005555','已购买1次'],['13800001234','新客'],['13800008888','已购买3次']]){
    await phone.fill(tel);
    assert.equal(await tag.count(),0);
    await button.click();
    assert.equal(await tag.innerText(),result);
    assert.ok(await tag.evaluate((el,theme)=>el.classList.contains(theme),result==='新客'?'t-tag--success':'t-tag--primary'));
    if(tel==='13800006666'){
      await page.mouse.move(2,2);
      await wait();
      const card=await page.locator('.entry').boundingBox();
      const buyer=await page.locator('.buyer').boundingBox();
      await page.screenshot({path:fileURLToPath(new URL('09-new.png',review)),clip:{...card,height:buyer.y+buyer.height+24-card.y},animations:'disabled'});
    }
  }
  await page.reload();
  await wait();
  console.log('省市区跨省切换、换号清除、绿色新客与蓝色购买次数通过');
}
async function checkContactInputs(page,wait) {
  const buyer=page.locator('.buyer input');
  const phone=buyer.first(), name=buyer.last();
  const tag=page.locator('.buyer .t-tag');
  const same=page.locator('.same');
  const check=page.locator('.detect');
  const inputs=page.locator('.receiver input');
  const recipient=inputs.first(), tel=inputs.last();
  const verify=async (checked,who,number)=>{
    assert.equal(await same.locator('input').isChecked(),checked);
    assert.equal(await page.locator('.synced').count(),0);
    assert.equal(await inputs.count(),2);
    assert.equal(await recipient.inputValue(),who);
    assert.equal(await tel.inputValue(),number);
  };
  const shot=async file=>{
    await page.mouse.move(3,3);
    await page.locator('.buyer h3').click();
    await wait();
    await page.screenshot({path:fileURLToPath(new URL(file,review)),clip:await page.locator('.entry').boundingBox(),animations:'disabled'});
  };
  await verify(false,'','');
  assert.equal(await name.inputValue(),'');
  assert.equal(await phone.inputValue(),'13800008888');
  await phone.press('Enter');
  await phone.press('Tab');
  assert.equal(await tag.count(),0);
  assert.equal(await name.inputValue(),'');
  await check.click();
  assert.equal(await name.inputValue(),'王晓宁');
  assert.equal(await tag.innerText(),'已购买3次');
  await verify(false,'','');
  await shot('10-detected.png');
  for(const [width,height] of [[1745,860],[1366,768],[1440,900]]){
    await page.setViewportSize({width,height});
    await wait();
    const before=await page.locator('.receiver').boundingBox();
    await same.click();
    await verify(true,'王晓宁','13800008888');
    const after=await page.locator('.receiver').boundingBox();
    assert.deepEqual(after,before);
    const confirm=await page.locator('.confirm:visible').boundingBox();
    assert.ok(confirm.y+confirm.height<=height && after.x+after.width<=width);
    if(width===1440)await shot('10-same.png');
    await same.click();
    await verify(false,'','');
    console.log(width,height,'勾选前后保留输入框且位置不变');
  }
  await recipient.fill('李文静');
  await tel.fill('13900006666');
  await same.click();
  await verify(true,'王晓宁','13800008888');
  await same.click();
  await verify(false,'李文静','13900006666');
  await phone.fill('13800006666');
  await phone.press('Enter');
  await phone.press('Tab');
  assert.equal(await tag.count(),0);
  assert.equal(await name.inputValue(),'');
  assert.equal(await name.getAttribute('placeholder'),'请输入姓名');
  await verify(false,'李文静','13900006666');
  await check.click();
  assert.equal(await name.getAttribute('placeholder'),'未在客户管理模块维护姓名');
  assert.equal(await tag.innerText(),'新客');
  await same.click();
  await verify(true,'','13800006666');
  await name.fill('周宁');
  await verify(true,'周宁','13800006666');
  await name.fill('');
  await phone.fill('13800008888');
  await phone.press('Tab');
  await verify(true,'','13800008888');
  assert.equal(await name.inputValue(),'');
  assert.equal(await tag.count(),0);
  await check.click();
  await verify(true,'王晓宁','13800008888');
  await recipient.fill('李女士');
  await verify(false,'李女士','13800008888');
  assert.equal(await name.inputValue(),'王晓宁');
  await phone.fill('13800007777');
  await check.click();
  assert.equal(await name.inputValue(),'');
  assert.equal(await name.getAttribute('placeholder'),'请输入姓名');
  assert.equal(await tag.innerText(),'新客');
  console.log('检测时机、换号、未维护姓名、先勾选后检测、独立收货与回填通过');
  await page.reload();
  await wait();
}
const browser=await chromium.launch();
const errors=[];
try{
  console.log('Chromium',browser.version());
  const page=await browser.newPage({viewport:{width:1440,height:900},deviceScaleFactor:1,locale:'zh-CN',offline:true});
  page.setDefaultTimeout(3000);
  page.on('pageerror',e=>{console.error(e.message);errors.push(e.message)});
  page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())});
  const wait=async()=>{await page.evaluate(()=>document.fonts.ready);await page.waitForTimeout(400)};
  for(const i of plans){
    await page.goto(new URL('preview.html?plan='+i,review).href);
    await wait();
    await page.locator('.contact:visible').waitFor();
    if(i===9){
      await page.locator('.detect').click();
      await page.mouse.move(3,3);
      await wait();
    }
    await page.screenshot({path:fileURLToPath(new URL(String(i).padStart(2,'0')+'.png',review)),animations:'disabled'});
    console.log(i,await page.locator('.contact:visible,.goods:visible,.confirm:visible,.cashier__body:visible').evaluateAll(ns=>ns.map(el=>[el.className.split(' ')[0],...['x','y','width','height'].map(k=>Math.round(el.getBoundingClientRect()[k])),el.scrollHeight-el.clientHeight])));
  }
  await page.goto(new URL('index.html',review).href);
  await page.reload();
  for(const i of plans){
    await page.locator('nav a').nth(i-1).click();
    await page.waitForFunction(n=>document.querySelector('img').src.endsWith(String(n).padStart(2,'0')+'.png')&&document.querySelector('img').naturalWidth===1440,i);
    await page.locator('#try').click();
    await wait();
    if(i===9)await checkRegionsAndPurchases(page,wait);
    if(i===7 || i===8 || i===9){
      const list=page.locator('.scrollable');
      const phone=page.locator('.buyer input').first();
      const name=page.locator('.buyer input').last();
      assert.equal(await page.locator('.utilities, .history, .paste').count(),0);
      assert.equal(await page.locator('.fields label').first().innerText().then(t=>t.includes('收货地址')),true);
      assert.equal(await page.locator('.line:visible').count(),8);
      assert.match(await list.innerText(),/手动添加/);
      assert.match(await list.innerText(),/定制/);
      if(i===7)assert.match(await page.locator('.checkout-foot').innerText(),/数量合计\s*13\s*件/);
      assert.equal(await page.locator('.detect:visible').count(),1);
      for(const [width,height] of [[1745,860],[1366,768],[1440,900]]){
        await page.setViewportSize({width,height});
        await wait();
        const metrics=await page.evaluate(()=>{
          const el=s=>document.querySelector(s);
          const rect=s=>el(s).getBoundingClientRect();
          const list=el('.scrollable');
          return {left:rect('.summary').right<rect('.entry').left,footer:rect('.confirm').bottom,
            image:rect('.identity img').height,copy:rect('.identity>div').height,
            scroll:list.scrollHeight-list.clientHeight,bar:getComputedStyle(list).scrollbarWidth,
            font:getComputedStyle(el('.meta b')).fontSize,meta:rect('.meta').height,
            row:rect('.line').height,rows:Math.floor(list.clientHeight/rect('.line').height)};
        });
        console.log(width,metrics);
        if(i===8)await checkDetails(page,width);
        assert.ok(metrics.left && metrics.footer<=height && metrics.scroll>0 && metrics.bar==='none');
        assert.ok(Math.abs(metrics.image-metrics.copy)<=2 && metrics.font==='12px' && metrics.rows>=4);
      }
      const anchor=await page.locator('.meta').boundingBox();
      await list.hover();
      await page.mouse.wheel(0,1200);
      await wait();
      assert.ok(await list.evaluate(el=>el.scrollTop>0));
      assert.deepEqual(await page.locator('.meta').boundingBox(),anchor);
      await list.evaluate(el=>el.scrollTop=0);
      await page.mouse.move(2,2);
      for(const [number,value,hint] of [
        ['13800006666','','未在客户管理模块维护姓名'],
        ['13800007777','','请输入姓名'],
        ['13800001234','','请输入姓名'],
        ['13800008888','王晓宁','请输入姓名']
      ]){
        await phone.fill(number);
        await phone.press('Tab');
        assert.equal(await name.inputValue(),value);
        assert.equal(await page.locator('.fields input').last().inputValue(),'');
        assert.equal(await name.getAttribute('placeholder'),hint);
        if(i===9)assert.equal(await page.locator('.buyer .t-tag').count(),0);
        else assert.equal(await page.locator('.buyer .t-tag').count(),Number(number==='13800006666'||number==='13800008888'));
        if(i===7 && number==='13800006666'){
          await page.mouse.move(2,2);await page.locator('.section-title h3').first().click();
          await wait();
          await page.screenshot({path:fileURLToPath(new URL('07-no-name.png',review)),animations:'disabled',clip:await page.locator('.entry').boundingBox()});
        }
      }
      await name.fill('');
      await page.locator('.detect').click();
      assert.equal(await name.inputValue(),'王晓宁');
      assert.match(await page.locator('.synced').innerText(),/王晓宁/);
      await page.reload();
      await wait();
    }
    if(i===6){
      assert.equal(await page.locator('.paste-box').count(),0);
      assert.equal(await page.locator('.synced:visible').count(),1);
      assert.equal(await page.locator('.goods .line').count(),3);
      assert.match(await page.locator('.checkout-foot').innerText(),/12,800.00/);
      for(const [width,height] of [[1366,768],[1440,900]]){
        await page.setViewportSize({width,height});
        await wait();
        const box=await page.locator('.confirm:visible').boundingBox();
        assert.ok(box.y+box.height<=height && box.x+box.width<=width);
        assert.ok(await page.locator('.fields').evaluate(el=>el.getBoundingClientRect().bottom<=document.querySelector('.checkout-foot').getBoundingClientRect().top));
      }
      await page.locator('.paste').click();
      await page.locator('.recognize').click();
      await page.locator('.paste-box').waitFor({state:'hidden'});
      assert.match(await page.locator('.fields input').last().inputValue(),/1201/);
    }
    if(i===2) await page.locator('.recognize').click();
    if(i===3){
      await page.locator('.place').nth(1).click();
      assert.equal(await page.locator('.place.chosen').count(),1);
      await page.locator('.place.chosen .t-link').click();
      assert.equal(await page.locator('.receiver input').first().inputValue(),'李文静');
    }
    if(i===10){
      await checkContactInputs(page,wait);
    }else{
      const same=page.locator('.same');
      if(i===3||i===5)await same.click();
      await page.locator('.synced').waitFor();
      await same.click();
      await page.locator('.receiver').waitFor();
      await same.click();
    }
    if(i<7){
      await page.locator('.history').click();
      await page.locator('.place').first().click();
    }
    await page.locator('.confirm:visible').click();
    await page.locator('.success:visible').waitFor();
    await page.locator('.success button').click();
    await wait();
    await page.locator('.cashier-order-actions__submit:visible').click();
    await page.locator('.contact:visible').waitFor();
    if(i===10){
      assert.equal(await page.locator('.same input').isChecked(),false);
      assert.equal(await page.locator('.buyer input').last().inputValue(),'');
      assert.equal(await page.locator('.buyer .t-tag').count(),0);
      assert.equal(await page.locator('.receiver input').last().inputValue(),'');
    }
    console.log('预览导航、收货人切换、模拟下单及返回通过',i);
    await page.goto(new URL('index.html#'+String(i).padStart(2,'0'),review).href);
  }
  assert.deepEqual(errors,[]);
}finally{await browser.close()}
