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
  for (let i=1;i<=5;i++){
    const no='0'+i;
    await page.goto(new URL('./review/'+no+'.html',import.meta.url).href);
    await page.waitForTimeout(700);
    await page.screenshot({path:path(no+'.png'),animations:'disabled'});
    const button=page.getByRole('button',{name:'确认登记收款',exact:true});
    console.log('检查',no, await button.boundingBox());
    if(process.argv.includes('--view'))continue;
    await button.waitFor();
    assert(await button.isEnabled());
    const input=page.locator('.amount input').first();
    await input.fill('12000');
    await page.locator('.amount .error').waitFor();
    assert(await button.isDisabled());
    await input.fill('4860');
    await page.locator('.balance').getByText('¥ 5,000.00').waitFor();
    if(i===2||i===4) {
      await page.locator('.nature input').first().click();
      await page.getByText('尾款',{exact:true}).last().click();
    }else await page.locator('.nature').getByText('尾款',{exact:true}).click();
    if(i!==5)await page.locator('.more .t-link').click();
    await page.locator('.remark textarea').fill('演示');
    await button.click();
    await page.getByText(/模拟登记成功/).waitFor();
    await page.locator('.payment').waitFor({state:'hidden'});
    const other=page.locator('.order-card').nth(1);
    await other.getByRole('button',{name:'操作'}).click();
    await page.getByText('登记收款',{exact:true}).filter({visible:true}).last().click();
    await page.locator(i===4?'.embedded':'.check').getByText(/青云里/).waitFor();
    await page.locator('.balance').getByText('¥ 7,360.00').waitFor();
  }
  await page.setViewportSize({width:1366,height:768});
  await page.goto(new URL('./review/index.html',import.meta.url).href);
  for(let i=1;i<=5;i++){
    await page.locator('a[href="#0'+i+'"]').click();
    const frame=page.frameLocator('iframe');
    const current=frame.locator('body[data-plan="'+i+'"]');
    await current.locator('.payment').waitFor();
    await page.waitForTimeout(450);
    const confirm=current.getByRole('button',{name:'确认登记收款',exact:true});
    const detail=current.locator(i===4?'.order-card__identity':'.identity').first();
    const [position,identity]=await Promise.all([confirm.boundingBox(),detail.boundingBox()]);
    const overflow=await current.evaluate(el=>el.scrollWidth>el.clientWidth);
    console.log(i,'确认按钮底部',position.y+position.height,'订单号顶部',identity.y,'水平溢出',overflow);
    assert(!overflow);
    if(i<=3) assert(position.y+position.height<=768 && identity.y>54);
    await confirm.scrollIntoViewIfNeeded();
    await current.getByRole('button',{name:'取消',exact:true}).last().click();
    await current.locator('.payment').waitFor({state:'hidden'});
  }
  assert.deepEqual(errors,[]);
} finally {await browser.close()}
