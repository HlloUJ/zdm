import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { renderDragSelection } from './preview-drag.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.resolve(here, '../review');
const source = pathToFileURL(path.join(out, 'preview.html')).href;
const plans = JSON.parse(await readFile(path.join(here, 'plans.json'), 'utf8'));
const { viewport, deviceScaleFactor, locale } = JSON.parse(await readFile(path.join(out, 'render.json'), 'utf8'));
const browser = await chromium.launch({ headless: true, channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome' });
try {
  const page = await browser.newPage({ viewport, deviceScaleFactor, locale, offline: true, reducedMotion: 'reduce' });
  const errors = [];
  page.on('pageerror', error => errors.push(String(error)));
  const dialog = page.locator('.t-dialog:visible');
  const workbench = dialog.locator('.bo-workbench');
  async function open(plan, editor) {
    const query = new URLSearchParams({ v: '01', rev: '20', plan, editor, editorRev: '1' });
    await page.goto(source + '?' + query);
    await workbench.waitFor();
    assert.equal(await workbench.getAttribute('data-plan'), plan);
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all([...document.images].map(image => image.decode()));
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    });
  }
  async function capture(file) {
    await page.mouse.move(0, 0);
    await dialog.screenshot({ path: path.join(out, file), animations: 'disabled' });
  }
  async function selectProduct(plan, name, id) {
    if (plan === '03') {
      const row = workbench.locator('tbody tr').filter({ hasText: name });
      await row.locator('.t-checkbox__input').click();
      assert.ok(await row.getByRole('checkbox').isChecked());
    } else if (plan === '05') {
      await workbench.locator('.bo-quick-select').click();
      await page.getByText(name + ' · ' + id, { exact: true }).last().click();
    } else {
      await workbench.getByRole('button', { name: '加入' + name, exact: true }).click();
    }
  }
  const dragOnly = process.argv[2] === 'drag';
  if (dragOnly) await renderDragSelection(page, source, out);
  for (const plan of dragOnly ? [] : plans) {
    await open(plan.id, 'sample');
    assert.equal(await workbench.locator('.bo-total .bh-money').innerText(), '¥2,940.00～3,540.00');
    assert.deepEqual(await workbench.locator('.bo-fixed-quantity').allTextContents(), ['1', '1']);
    const stepper = workbench.getByRole('group', { name: '可调节金属桌腿默认数量', exact: true });
    const input = stepper.locator('input');
    assert.equal(await input.inputValue(), '4');
    await capture('editor-' + plan.id + '.png');
    await input.fill('6');
    await input.press('Tab');
    await workbench.locator('.bo-total').getByText('¥3,120.00～3,720.00', { exact: true }).waitFor();
    await stepper.locator('button').first().click();
    assert.equal(await input.inputValue(), '5');
    await stepper.locator('button').last().click();
    assert.equal(await input.inputValue(), '6');
    await open(plan.id, 'new');
    assert.ok((await workbench.locator('.bo-total').innerText()).includes('—'));
    if (plan.id === '01') await capture('01-create-form.png');
    await selectProduct(plan.id, '云白岩板伸缩餐桌', '812041');
    await selectProduct(plan.id, '可调节金属桌腿', '720041');
    await selectProduct(plan.id, '上门安装', '630001');
    assert.deepEqual(await workbench.locator('.t-input-number input').evaluateAll(inputs => inputs.map(input => input.value)), ['1', '1']);
    assert.deepEqual(await workbench.locator('.bo-fixed-quantity').allTextContents(), ['1']);
    assert.equal(await workbench.locator('.bo-total .bh-money').innerText(), '¥2,590.00～3,190.00');
    await open(plan.id, '8');
    assert.equal(await stepper.locator('input').inputValue(), '4');
    if (plan.id === '01') await capture('01-edit-form.png');
    console.log(plan.id, plan.title, '新增、编辑及数量显示已核对');
  }
  const template = await readFile(path.join(here, 'gallery.html'), 'utf8');
  await writeFile(path.join(out, 'editor-options.html'), template.replace('/* plans */', () => JSON.stringify(plans)));
  await page.goto(pathToFileURL(path.join(out, 'editor-options.html')).href + '?editorRev=' + (dragOnly ? '26' : '1') + '#01');
  await page.locator('#shot').evaluate(img => img.decode());
  assert.equal(await page.locator('nav a').count(), 5);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
