import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { ids, menuNames, openPreview, openPlate, settle, inspect, viewport } from './preview-tools.mjs';

const dir = fileURLToPath(new URL('./review', import.meta.url));
await openPreview(async page => {
  const modes = page.locator('.review-switch .t-radio-button');
  const filter = page.locator('.cost-board .t-radio-button');
  const inputs = page.locator('.cost-grid [role=textbox]');
  const save = page.getByRole('button', { name: '保存', exact: true });
  const search = page.locator('.cost-search input');
  const menu = kind => page.locator('[data-menu-path="cost-' + kind + '"]');
  const issues = [];
  const pick = async plan => {
    await modes.nth(plan - 1).click();
    await page.locator('[data-plan="' + plan + '"]').waitFor();
    assert.ok((await page.title()).endsWith((await modes.nth(plan - 1).innerText()).trim()));
  };
  assert.equal(await modes.count(),5);
  assert.equal(await save.isDisabled(), true);
  for (const [i, kind] of ids.entries()) {
    assert.equal((await menu(kind).textContent()).trim(),menuNames[i]);
    await menu(kind).click();
    await page.waitForSelector('[data-cost-key^="' + kind + '-"]');
    for (const plan of [1,2,3,4,5]) {
      await pick(plan);
      assert.equal(await inputs.count(),plan === 5 ? 3 : 20);
      assert.match(await filter.last().innerText(),/未填写\s*6/);
      assert.equal(await inputs.nth(1).innerText(),'');
      await inputs.nth(1).click();
      await page.keyboard.type('0');
      await page.keyboard.press('Enter');
      assert.equal(await inputs.nth(2).evaluate(n => n === document.activeElement),true);
      assert.equal(await inputs.nth(1).innerText(),'0.00');
      await page.keyboard.press('ArrowUp');
      assert.equal(await inputs.nth(1).evaluate(n => n === document.activeElement),true);
      await page.keyboard.type('168.35');
      await page.keyboard.press('Tab');
      assert.equal(await inputs.nth(1).innerText(),'168.35');
      assert.equal(await save.isEnabled(),true);
      await inputs.nth(1).click();
      await page.keyboard.press('Backspace');
      await inputs.first().click();
      assert.equal(await inputs.nth(1).innerText(),'');
      assert.equal(await save.isDisabled(),true);
      if (plan === 5) {
        await page.locator('.item-list button').nth(1).click();
        assert.equal(await inputs.count(),2);
        await page.locator('.item-list button').first().click();
      }
    }
    console.log(menuNames[i], '5 种布局，键盘换行、零元、金额和清空草稿通过');
  }
  await menu('finished').click();
  await pick(2);
  await inputs.nth(1).click();
  await page.keyboard.type('1256.55');
  await pick(4);
  assert.equal(await inputs.nth(1).innerText(),'1,256.55');
  await menu('slab').click();
  assert.equal(await inputs.nth(1).innerText(),'');
  await menu('finished').click();
  assert.equal(await inputs.nth(1).innerText(),'1,256.55');
  await filter.last().click();
  assert.equal(await inputs.count(),6);
  assert.equal(await inputs.nth(0).innerText(),'1,256.55');
  await save.click();
  await page.locator('.t-message').waitFor();
  assert.equal(await inputs.count(),5);
  assert.equal(await save.isDisabled(),true);
  await filter.first().click();
  await search.fill('861206');
  assert.equal(await inputs.count(),1);
  assert.equal(await inputs.first().innerText(),'1,256.55');
  await search.fill('无匹配内容');
  assert.equal(await page.locator('.cost-empty').count(),1);
  await search.fill('');
  assert.equal(await inputs.count(),20);
  await page.getByRole('button',{name:'全屏显示'}).click();
  await page.locator('.cost-board.expanded').waitFor();
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('.cost-board.expanded').count(),0);
  console.log('跨布局和菜单保留草稿、筛选、模拟保存、重新查价、全屏通过');
  await page.reload();
  await page.waitForSelector('.cost-grid .sheet-value');
  assert.equal(await inputs.nth(1).innerText(),'');
  await settle(page);
  if (process.argv.includes('--inspect')) await page.screenshot({path:dir + '/chooser.png'});
  for (const width of [1560,1280,1024,900]) {
    await page.setViewportSize({ width, height: width===1560 ? 960 : 800 });
    for (const kind of ids) {
      if (width > 991) await menu(kind).click();
      else {
        await page.goto(new URL('./review/index.html?kind=' + kind,import.meta.url).href);
        await page.waitForSelector('[data-cost-key^="' + kind + '-"]');
      }
      for (const plan of [1,2,3,4,5]) {
        await pick(plan);
        await settle(page);
        const status = await inspect(page);
        if (status.xOverflow > 1 || status.overflow.length || (width>=1280 && status.listScroll>1)) {
          issues.push({width,kind,plan,...status});
        }
        if (process.argv.includes('--inspect') && width===1024 && kind==='slab' && plan===2)
          await page.screenshot({ path:dir+'/narrow.png' });
      }
    }
  }
  if (issues.length) console.log('需核对',JSON.stringify(issues));
  assert.equal(issues.length,0);
  console.log('四档宽度下 60 个布局检查通过');
});
if (process.argv.includes('--match')) {
  await openPreview(async page => {
    for (const kind of ids) {
      for (let plan=1;plan<=5;plan++) {
        await openPlate(page,kind,plan);
        const bytes = await page.screenshot({animations:'disabled'});
        const saved = await readFile(dir+'/0'+plan+'-'+kind+'.png');
        assert.ok(bytes.equals(saved),'画面与图稿不一致 '+kind+' '+plan);
      }
    }
    console.log('已复核 15 张原始 PNG 与独立入口画面一致',viewport);
  },'?raw');
}
