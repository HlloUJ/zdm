import { chromium } from 'playwright';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
const review=new URL('./review/',import.meta.url);
const variant=process.argv.find(arg=>/^--(?:0[6-9]|1[0-9]|2[0-2])$/.test(arg));
const variants=[13,14,15,16,17];
const plans=variant?[Number(variant.slice(2))]:process.argv.includes('--new')?variants:[1,2,3,4,5,6,7,8,9,10,11,12,...variants,18,19,20,21,22];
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
async function checkOwnerAndNote(page,wait,plan){
  const entry=page.locator('.entry');
  const owner=entry.locator('.staff-field');
  const note=entry.locator('.checkout-remark textarea');
  const name=page.locator('.buyer input').last();
  const tag=page.locator('.buyer .t-tag');
  const detect=page.locator('.detect');
  const same=page.locator('.same');
  const capture=async (file,clip)=>{
    if(variants.includes(plan) && !file.endsWith('-detected.png'))return;
    await page.mouse.move(2,2);
    await wait();
    await page.screenshot({path:fileURLToPath(new URL(file,review)),clip,animations:'disabled'});
  };
  const selectedOwner=async()=>owner.evaluate(el=>[el.innerText,...Array.from(el.querySelectorAll('input'),input=>input.value+' '+input.placeholder)].join(' '));
  if(plan>=12){
    await detect.click();
    await page.locator('.buyer h3').click();
    await capture(plan+'-detected.png',await entry.boundingBox());
    await page.reload();
    await wait();
  }
  assert.match(await selectedOwner(),/林晓雨/);
  assert.equal(await note.inputValue(),'');
  assert.equal(await page.locator('.goods .meta').count(),0);
  assert.equal(await same.locator('input').isChecked(),false);
  for(const [width,height] of [[1745,860],[1366,768],[1440,900]]){
    await page.setViewportSize({width,height});
    await wait();
    const metrics=await entry.evaluate(el=>{
      const box=s=>el.querySelector(s).getBoundingClientRect();
      const sheet=el.getBoundingClientRect();
      return {overflow:el.scrollHeight-el.clientHeight,owner:box('.staff-field').bottom,buyer:box('.buyer').top,
        address:box('.fields').bottom,remark:box('.checkout-remark').top,textarea:box('textarea').bottom,
        end:sheet.bottom,confirm:document.querySelector('.confirm').getBoundingClientRect().bottom};
    });
    console.log(width,metrics);
    if(plan>=19){
      const address=entry.locator('.fields');
      if(plan>=21){
        assert.equal(await address.locator('.address-input > .t-input__wrap > .t-input').count(),1);
        assert.equal(await address.locator('.address-region .t-cascader input').count(),1);
        assert.equal(await address.locator('input[placeholder="请输入街道、小区和门牌号"]').count(),1);
      }else{
        assert.equal(await address.locator('input').count(),1);
        assert.equal(await address.locator('.t-input').count(),1);
      }
      const edges=await entry.evaluate(el=>{
        const edge=s=>{const {left,right}=el.querySelector(s).getBoundingClientRect();return [left,right]};
        return {address:edge('.fields .t-input'),note:edge('.checkout-remark textarea'),
          owner:edge('.staff-field .t-select'),name:edge('.buyer .t-form-item__buyerName .t-input'),
          label:edge('.staff-field label'),phone:edge('.buyer label')};
      });
      assert.deepEqual(edges.address,edges.note);
      assert.deepEqual(edges.owner,edges.name);
      assert.equal(edges.label[0],edges.phone[0]);
    }
    if(plan===18){
      const bounds=await entry.evaluate(el=>{
        const edge=s=>{const {left,right,top,bottom}=el.querySelector(s).getBoundingClientRect();return {left,right,top,bottom}};
        return {ownerLabel:edge('.staff-field label'),phoneLabel:edge('.buyer .t-form-item__phone label'),
          owner:edge('.staff-field .t-select'),name:edge('.buyer .t-form-item__buyerName .t-input'),
          region:edge('.t-cascader'),detail:edge('.t-form-item__detail .t-input')};
      });
      assert.equal(bounds.ownerLabel.left,bounds.phoneLabel.left);
      assert.equal(bounds.owner.left,bounds.name.left);
      assert.equal(bounds.owner.right,bounds.name.right);
      assert.equal(bounds.region.right,bounds.detail.left);
      assert.equal(bounds.region.top,bounds.detail.top);
      assert.equal(bounds.region.bottom,bounds.detail.bottom);
      console.log('负责人标题靠左、下拉框和姓名同宽对齐，地址同行无间隙',width,bounds.owner.left,bounds.owner.right);
    }
    if(plan===12){
      const edges=await entry.locator('.t-form__item .t-form__controls').evaluateAll(nodes=>nodes.map(n=>Math.round(n.getBoundingClientRect().x)));
      assert.equal(edges.length,8);
      assert.equal(new Set(edges).size,1,JSON.stringify(edges));
      assert.equal(await entry.locator('.section-title h3').count(),2);
    }
    assert.ok(metrics.owner<metrics.buyer && metrics.address<=metrics.remark);
    assert.ok(metrics.overflow<=0 && metrics.textarea<=metrics.end && metrics.confirm<=height);
  }
  const requiredFields=plan>=19?6:7; // 从 19 起在同一表单项里依次校验地区和详情
  assert.equal(await entry.locator('.t-form__label--required').count(),requiredFields);
  const fields=entry.locator('.t-form__item');
  const phone=page.locator('.buyer input').first();
  const submit=page.locator('.confirm:visible');
  const messages=page.locator('.t-message:visible');
  if(plan>=19){
    assert.deepEqual(await entry.locator('.buyer label').allTextContents(),['联系电话','姓名']);
    assert.deepEqual(await entry.locator('.receiver label').allTextContents(),['姓名','联系电话']);
    assert.equal(await phone.getAttribute('placeholder'),'请输入联系电话');
    for(const number of ['','123','0716-1234567','13800008888111']){
      await phone.fill(number);
      assert.equal(await detect.isEnabled(),true);
      await detect.click();
      if(number)assert.equal(await tag.innerText(),'新客');
    }
    await phone.fill('13800008888');
    assert.equal(await tag.count(),0);
  }
  await owner.locator('.t-select').hover();
  await owner.locator('.t-input__clear:visible,.t-input__suffix-clear:visible,.t-icon-close-circle-filled:visible,.t-icon-close-circle:visible').first().click();
  await detect.click();
  await wait();
  assert.equal(await tag.count(),0);
  assert.equal(await name.inputValue(),'');
  assert.equal(await messages.count(),1);
  assert.equal((await messages.innerText()).trim(),'请选择订单负责人');
  assert.equal(await entry.locator('.t-is-error').count(),0);
  await capture(plan+'-warning.png');
  await messages.first().waitFor({state:'hidden',timeout:6500});
  await phone.fill('');
  await submit.click();
  await wait();
  assert.equal(await messages.count(),1);
  assert.equal((await messages.innerText()).trim(),'表单校验未通过，请检查标红字段');
  await capture(plan+'-errors.png');
  console.log('标红字段',await entry.locator('.t-is-error').evaluateAll(els=>els.map(el=>el.closest('.t-form__item')?.innerText)));
  assert.equal(await entry.locator('.t-form__item:has(.t-is-error)').count(),requiredFields);
  const receiverErrors=plan===14?['请输入联系电话','请输入收货人']:['请输入收货人','请输入联系电话'];
  const expectedErrors=plan>=19?
    ['请选择订单负责人','请输入联系电话','请输入姓名','请输入姓名','请输入联系电话','请选择收货地址']:
    ['请选择订单负责人','请输入手机号码','请输入姓名',...receiverErrors,'请选择收货地址','请输入详细地址'];
  for(const [i,text] of expectedErrors.entries()){
    assert.ok((await fields.nth(i).innerText()).includes(text),text);
  }
  await page.reload();
  await wait();
  console.log('必填标记、检测前置警告、提交汇总和字段文案通过');
  await detect.click();
  assert.equal(await name.inputValue(),'王晓宁');
  await same.click();
  assert.equal(await entry.locator('.receiver').getByPlaceholder(plan>=19?'请输入姓名':'请输入收货人',{exact:true}).inputValue(),'王晓宁');
  assert.equal(await entry.locator('.receiver').getByPlaceholder('请输入联系电话',{exact:true}).inputValue(),'13800008888');
  await note.fill('送货前一天电话联系，电梯入户。');
  await owner.locator('.t-select').click();
  await page.locator('.t-select-option:visible').first().waitFor();
  await capture(plan+'-owner.png',await entry.boundingBox());
  await page.locator('.t-select-option:visible').filter({hasText:'周明'}).click();
  await wait();
  assert.match(await selectedOwner(),/周明/);
  assert.equal(await name.inputValue(),'');
  assert.equal(await tag.count(),0);
  assert.equal(await entry.locator('.receiver').getByPlaceholder(plan>=19?'请输入姓名':'请输入收货人',{exact:true}).inputValue(),'');
  await page.locator('.buyer input').first().fill('13800007777');
  await detect.click();
  assert.equal(await name.inputValue(),'周女士');
  assert.equal(await entry.locator('.receiver').getByPlaceholder(plan>=19?'请输入姓名':'请输入收货人',{exact:true}).inputValue(),'周女士');
  await page.getByRole('button',{name:'返回选品'}).click();
  await page.locator('.cashier-order-actions__submit:visible').waitFor();
  const panel=page.locator('.order-panel:visible');
  assert.doesNotMatch(await panel.innerText(),/订单负责人|订单备注|送货前一天/);
  assert.equal(await panel.locator('.cashier-footer-note,[aria-label="删除订单备注"],.owner-caption').count(),0);
  assert.equal(await panel.getByRole('button',{name:'手动添加',exact:true}).count(),1);
  await capture(plan+'-catalog.png');
  await page.locator('.cashier-order-actions__submit:visible').click();
  await wait();
  assert.match(await selectedOwner(),/周明/);
  assert.equal(await note.inputValue(),'送货前一天电话联系，电梯入户。');
  await note.fill('试'.repeat(200));
  assert.equal((await note.inputValue()).length,200);
  await note.fill('');
  if(plan>=21){
    const box=entry.locator('.fields');
    const picker=box.locator('.t-cascader input');
    const street=box.getByPlaceholder('请输入街道、小区和门牌号');
    const menus=page.locator('.t-cascader__menu:visible');
    const width=async()=>box.locator('.address-region').evaluate(el=>el.getBoundingClientRect().width);
    const checkFrame=async()=>assert.ok(await box.evaluate(el=>{
      const slot=el.querySelector('.address-region');
      const line=getComputedStyle(slot,'::after');
      const inner=getComputedStyle(slot.querySelector('.t-input'));
      const outer=getComputedStyle(el.querySelector('.t-input'));
      return line.height==='16px' && line.borderLeftWidth==='1px' && inner.boxShadow==='none'
        && inner.borderLeftWidth==='0px' && outer.boxShadow!=='none';
    }));
    const emptyWidth=await width();
    await picker.click();
    await menus.first().waitFor();
    assert.equal(await page.locator('.t-cascader__popup:visible input').count(),0);
    await wait();
    await checkFrame();
    for(const [idx,text] of ['湖北省','武汉市','江岸区'].entries()){
      const column=menus.nth(idx);
      if(idx===2){
        await column.waitFor();
        await capture(plan+'-region.png');
      }
      await column.getByText(text,{exact:true}).click();
    }
    await wait();
    assert.ok(await street.evaluate(input=>document.activeElement===input));
    assert.equal(await picker.inputValue(),'湖北省 / 武汉市 / 江岸区');
    const shortWidth=await width();
    assert.ok(shortWidth>emptyWidth);
    await checkFrame();
    await capture(plan+'-selected.png',await entry.boundingBox());
    await submit.click();
    await wait();
    assert.match(await box.innerText(),/请输入详细地址/);
    assert.equal(await page.locator('.success:visible').count(),0);
    await street.fill('解放大道 123 号');
    await wait();
    assert.equal(await box.locator('.t-is-error').count(),0);
    await picker.click();
    await menus.nth(2).waitFor();
    await picker.fill('呼和浩特市新城区');
    await menus.first().locator('.t-cascader__item').filter({hasText:'内蒙古自治区/呼和浩特市/新城区'}).click();
    await wait();
    assert.equal(await street.inputValue(),'解放大道 123 号');
    assert.equal(await picker.inputValue(),'内蒙古自治区 / 呼和浩特市 / 新城区');
    const longWidth=await width();
    assert.ok(longWidth>shortWidth);
    await street.selectText();
    await street.press('Backspace');
    assert.equal(await picker.inputValue(),'内蒙古自治区 / 呼和浩特市 / 新城区');
    await street.fill('解放大道 123 号');
    await picker.click();
    await menus.nth(2).waitFor();
    await picker.fill('江岸区');
    await menus.first().locator('.t-cascader__item').filter({hasText:'湖北省/武汉市/江岸区'}).click();
    await wait();
    assert.equal(await width(),shortWidth);
    assert.equal(await street.inputValue(),'解放大道 123 号');
    assert.equal(await picker.inputValue(),'湖北省 / 武汉市 / 江岸区');
    await messages.first().waitFor({state:'hidden',timeout:6500});
    await checkFrame();
    await capture(plan+'-address.png',await entry.boundingBox());
    if(plan===22){
      await picker.click();
      await menus.nth(2).waitFor();
      await picker.fill('东城区');
      await menus.first().locator('.t-cascader__item').filter({hasText:'北京市/北京市/东城区'}).click();
      await wait();
      assert.equal(await picker.inputValue(),'北京市 / 北京市 / 东城区');
      await street.fill('东长安街 8 号');
      await page.mouse.move(2,2);
      await wait();
      const control=box.locator('.address-region-control');
      const color=()=>control.evaluate(el=>getComputedStyle(el).backgroundColor);
      const idle=await color();
      await picker.hover();
      await wait();
      assert.equal(await color(),idle);
      assert.equal(idle,'rgba(0, 0, 0, 0)');
      assert.ok(await control.locator('.t-input__clear').isVisible());
      await checkFrame();
      await page.screenshot({path:fileURLToPath(new URL('22-hover.png',review)),clip:await entry.boundingBox(),animations:'disabled'});
    }
    await entry.locator('.shipping h3').click();
    await wait();
    assert.equal(await box.locator('.t-input--focused').count(),0);
    console.log('短竖线、单一外框、内联筛选、详情独立编辑和地区自适应宽度通过',emptyWidth,shortWidth,longWidth);
    return;
  }
  if(plan===20){
    const box=entry.locator('.fields');
    const address=box.locator('input');
    const picker=box.getByRole('button',{name:'选择省市区'});
    assert.equal(await box.locator('.t-input .region-picker').count(),1);
    assert.equal(await address.getAttribute('placeholder'),'请输入街道、小区和门牌号');
    await picker.click();
    for(const [idx,text] of ['湖北省','荆州市','沙市区'].entries()){
      const column=page.locator('.t-cascader__menu:visible').nth(idx);
      if(idx===2){
        await column.waitFor();
        await capture('20-region.png');
      }
      await column.getByText(text,{exact:true}).click();
    }
    await wait();
    assert.ok(await address.evaluate(input=>document.activeElement===input));
    assert.equal(await picker.innerText(),'湖北省 / 荆州市 / 沙市区');
    assert.equal(await address.inputValue(),'');
    await capture('20-selected.png',await entry.boundingBox());
    await submit.click();
    await wait();
    assert.match(await box.innerText(),/请输入详细地址/);
    assert.equal(await page.locator('.success:visible').count(),0);
    await address.click();
    await page.keyboard.insertText('北京中路 12 号');
    await wait();
    assert.equal(await box.locator('.t-is-error').count(),0);
    assert.equal(await address.inputValue(),'北京中路 12 号');
    await picker.click();
    await page.locator('.t-cascader__menu:visible').last().getByText('荆州区',{exact:true}).click();
    await wait();
    assert.equal(await address.inputValue(),'北京中路 12 号');
    assert.equal(await picker.innerText(),'湖北省 / 荆州市 / 荆州区');
    await address.selectText();
    await address.press('Backspace');
    assert.equal(await address.inputValue(),'');
    assert.equal(await picker.innerText(),'湖北省 / 荆州市 / 荆州区');
    await page.keyboard.insertText('北京中路 12 号');
    await picker.click();
    await page.locator('.t-cascader__menu:visible').last().getByText('沙市区',{exact:true}).click();
    await wait();
    assert.equal(await picker.innerText(),'湖北省 / 荆州市 / 沙市区');
    assert.equal(await box.locator('.t-input--focused').count(),1);
    assert.equal(await box.locator('input').count(),1);
    assert.equal(await box.evaluate(el=>[el.querySelector('.region-picker'),el.querySelector('input')].every(node=>{
      const css=getComputedStyle(node);
      return css.borderLeftWidth==='0px' && css.borderRightWidth==='0px' && css.boxShadow==='none';
    })),true);
    await messages.first().waitFor({state:'hidden',timeout:6500});
    await capture('20-address.png',await entry.boundingBox());
    console.log('单框双区、无内框、改选保留、删除独立、接续输入与地址校验通过');
    return;
  }
  if(plan===19){
    const box=entry.locator('.fields');
    const address=box.locator('input');
    await address.click();
    for(const [idx,text] of ['湖北省','荆州市','沙市区'].entries()){
      const column=page.locator('.t-cascader__menu:visible').nth(idx);
      if(idx===2){
        await column.waitFor();
        await capture('19-region.png');
      }
      await column.getByText(text,{exact:true}).click();
    }
    await wait();
    assert.ok(await address.evaluate(input=>document.activeElement===input));
    assert.equal(await address.inputValue(),'湖北省荆州市沙市区');
    await submit.click();
    await wait();
    assert.match(await box.innerText(),/请输入详细地址/);
    assert.equal(await page.locator('.success:visible').count(),0);
    await address.click();
    await address.press('End');
    await page.keyboard.insertText('北京中路 12 号');
    await wait();
    assert.equal(await address.inputValue(),'湖北省荆州市沙市区北京中路 12 号');
    assert.equal(await box.locator('.t-is-error').count(),0);
    await address.selectText();
    assert.ok(await address.evaluate(i=>i.selectionStart===0 && i.selectionEnd===i.value.length));
    await address.press('End');
    await box.getByRole('button',{name:'选择省市区'}).click();
    await page.locator('.t-cascader__menu:visible').last().getByText('荆州区',{exact:true}).click();
    await wait();
    assert.equal(await address.inputValue(),'湖北省荆州市荆州区北京中路 12 号');
    await box.getByRole('button',{name:'选择省市区'}).click();
    await page.locator('.t-cascader__menu:visible').last().getByText('沙市区',{exact:true}).click();
    await wait();
    assert.equal(await address.inputValue(),'湖北省荆州市沙市区北京中路 12 号');
    assert.equal(await box.locator('.t-input--focused').count(),1);
    await capture('19-address.png',await entry.boundingBox());
    console.log('单框选区、详细地址必填、连续输入、整行全选和改选保留通过');
    return;
  }
  await entry.locator('.t-cascader').first().click();
  for(const [idx,text] of ['广东省','佛山市','顺德区'].entries()){
    await page.locator('.t-cascader__menu:visible').nth(idx).getByText(text,{exact:true}).click();
  }
  const street=page.locator('.fields input').last();
  if(plan===18){
    await wait();
    assert.ok(await street.evaluate(input=>document.activeElement===input));
    await page.keyboard.insertText('北滘镇悦庭花园 3 栋 1201 室');
    assert.equal(await street.inputValue(),'北滘镇悦庭花园 3 栋 1201 室');
    await entry.locator('.shipping h3').click();
    await capture('18-address.png',await entry.boundingBox());
    await entry.locator('.t-cascader').click();
    await page.locator('.t-cascader__menu:visible').last().getByText('南海区',{exact:true}).click();
    await wait();
    assert.equal(await street.inputValue(),'北滘镇悦庭花园 3 栋 1201 室');
    assert.ok(await street.evaluate(input=>document.activeElement===input));
    await entry.locator('.t-cascader').click();
    await page.locator('.t-cascader__menu:visible').last().getByText('顺德区',{exact:true}).click();
  }else await street.fill('北滘镇悦庭花园 3 栋 1201 室');
  await page.mouse.move(2,2);
  await wait();
  console.log('切换负责人、重新检测、备注及返回选品保留检查通过');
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
    await page.goto(new URL(i===22?'preview.html':'preview.html?plan='+i,review).href);
    await page.locator('main.plan'+i).waitFor();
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
  if(variants.every(i=>plans.includes(i))){
    await page.setViewportSize({width:1680,height:1280});
    await page.waitForFunction(()=>document.querySelectorAll('.frame img').length===6 && Array.from(document.querySelectorAll('.frame img')).every(img=>img.naturalWidth===1440));
    await page.mouse.move(0,0);
    await wait();
    await page.screenshot({path:fileURLToPath(new URL('13-compare.png',review)),fullPage:true,clip:await page.locator('#grid').boundingBox(),animations:'disabled'});
    await page.setViewportSize({width:1440,height:900});
  }
  await page.goto(new URL('index.html#01',review).href);
  await page.reload();
  for(const i of plans){
    await page.locator('nav a').nth(i-1).click();
    await page.waitForFunction(n=>document.querySelector('#original img').src.endsWith(String(n).padStart(2,'0')+'.png')&&document.querySelector('#original img').naturalWidth===1440,i);
    await page.locator('#try').click();
    await page.locator('main.plan'+i).waitFor();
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
    if(i>=11){
      await checkOwnerAndNote(page,wait,i);
    }else if(i===10){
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
    if(i>=11){
      assert.equal(await page.locator('.checkout-remark textarea').inputValue(),'');
      assert.match(await page.locator('.staff-field').evaluate(el=>el.innerText+' '+el.querySelector('input').value),/林晓雨/);
    }
    if(i>=10){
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
