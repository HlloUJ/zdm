import { chromium } from 'playwright';
import { strict as assert } from 'node:assert';
import { fileURLToPath } from 'node:url';

const review = new URL('./review/', import.meta.url);
const browser = await chromium.launch();
const errors = [];
const viewport = {width:1745, height:860};
const page = await browser.newPage({viewport, deviceScaleFactor:1.5, locale:'zh-CN', offline:true});
page.setDefaultTimeout(3500);
page.on('pageerror', e => errors.push(e.message));
page.on('request', req => { if (/^https?:/.test(req.url())) errors.push(req.url()); });
const trigger = page.locator('.owner-trigger');
const popup = page.locator('.t-select-option:visible');
const dialog = page.locator('.cashier-receipt-dialog:visible');
const settle = async () => { await page.mouse.move(5, 5); await page.waitForTimeout(325); };
async function shot(name, clip) {
  await page.screenshot({path:fileURLToPath(new URL(name+'.png',review)), clip, animations:'disabled'});
}
async function checkOwnerTypography() {
  const styles = await page.locator('.owner-label, .owner-value, .owner-tools .t-button').evaluateAll(nodes =>
    nodes.map(node => {
      const { color, fontFamily, fontSize, fontWeight, lineHeight } = getComputedStyle(node);
      return { color, fontFamily, fontSize, fontWeight, lineHeight };
    }));
  assert.equal(styles.length, 4);
  for (const style of styles) assert.deepEqual(style, styles[3]);
  console.log('01', styles[0]);
}
try {
  const plans = process.argv.includes('--01') ? [1] : [1, 2, 3, 4, 5];
  for (const i of plans) {
    const id = '0'+i;
    await page.goto(new URL('preview.html?plan='+i, review).href);
    await trigger.waitFor();
    await page.evaluate(() => document.fonts.ready);
    await settle();
    assert.match(await trigger.innerText(),/林晓雨/);
    if (i === 1) await checkOwnerTypography();
    const panel = await page.locator('.order-panel').boundingBox();
    const row = await page.locator('.cashier-members-actions').boundingBox();
    const crop = {x:Math.floor(panel.x)-4, y:Math.floor(row.y+row.height)-322,width:Math.ceil(panel.width)+8,height:504};
    await shot(id);
    await shot(id+'-default',{...crop,y:crop.y+224,height:280});
    await trigger.click();
    await popup.first().waitFor();
    await settle();
    assert.deepEqual(await popup.allTextContents(),['林晓雨','周明','陈佳宁','王思远','刘洋','赵欣']);
    assert.ok((await popup.last().boundingBox()).y < row.y+row.height);
    await shot(id+'-open',crop);
    await popup.filter({hasText:'陈佳宁'}).click();
    await settle();
    assert.equal(await popup.count(),0);
    assert.match(await trigger.innerText(),/陈佳宁/);
    if (i === 1) await checkOwnerTypography();
    await shot(id+'-changed',{...crop,y:crop.y+224,height:280});
    await page.locator('.cashier-order-actions__submit').click();
    await dialog.waitFor();
    await settle();
    assert.match((await dialog.locator('.owner-readout').innerText()).replace(/\s/g,''),/订单负责人：?陈佳宁/);
    assert.match(await dialog.innerText(),/20,400.00/);
    if (i === 1) {
      const owner = dialog.locator('.order-receipt__note > .owner-readout');
      const note = dialog.locator('.cashier-footer-note__summary');
      assert.equal(await owner.innerText(), '订单负责人：陈佳宁');
      const readStyle = el => {
        const {fontSize, fontWeight, lineHeight, color, fontFamily} = getComputedStyle(el);
        return {fontSize, fontWeight, lineHeight, color, fontFamily};
      };
      assert.deepEqual(await owner.evaluate(readStyle), await note.evaluate(readStyle));
      const [amount, person, remark] = await Promise.all(
        [dialog.locator('.order-receipt__total'), owner, note].map(el => el.boundingBox()));
      assert.equal(person.x, remark.x);
      assert.ok(amount.y + amount.height <= person.y && person.y + person.height <= remark.y);
      console.log('负责人和备注', await owner.evaluate(readStyle), person.y, remark.y);
    }
    const box=await dialog.boundingBox();
    await shot(id+'-review',{x:Math.floor(box.x)-16,y:Math.floor(box.y)-16,width:Math.ceil(box.width)+32,height:Math.ceil(box.height)+32});
    await dialog.getByText('确认',{exact:true}).click();
    await dialog.waitFor({state:'hidden'});
    await trigger.click();
    await popup.first().waitFor();
    await page.locator('.cashier-header__brand').click();
    await trigger.waitFor();
    assert.match(await trigger.innerText(),/陈佳宁/);
    await page.setViewportSize({width:1225,height:720});
    await settle();
    await trigger.focus();
    await page.keyboard.press('Enter');
    await popup.first().waitFor();
    await page.keyboard.press('Escape');
    await trigger.waitFor();
    await page.setViewportSize(viewport);
    console.log(id, 'OK', box.height);
  }
  assert.deepEqual(errors,[]);
} catch(e) {
  console.log(errors, await page.locator('body').innerText().then(s=>s.slice(-250)));
  await shot('debug');
  throw e;
} finally { await browser.close(); }
