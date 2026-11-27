import assert from 'node:assert/strict';
import path from 'node:path';

export async function renderDragSelection(page, source, out) {
  const form = page.locator('.t-dialog:visible');
  const board = form.locator('.ds-workspace');
  const area = name => board.locator('[data-zone="' + name + '"]');
  const card = id => area('A').locator('[data-product="' + id + '"]');
  const member = id => area('B').locator('[data-member="' + id + '"]');
  const receipt = name => area('C').locator('tbody tr').filter({ hasText: name }).locator('td').allTextContents();
  const amount = () => area('C').locator('.ds-receipt-total').innerText();
  const leg = '720041';
  async function open(editor) {
    await page.goto(source + '?' + new URLSearchParams({ v: '01', rev: '20', plan: '01', editor, editorRev: '2' }));
    await board.waitFor();
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all([...document.images].map(image => image.decode()));
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    });
  }
  async function capture(name) {
    await page.mouse.move(0, 0);
    await form.screenshot({ path: path.join(out, name), animations: 'disabled' });
  }
  async function checkLayout() {
    const [all, a, b, c] = await Promise.all([board, area('A'), area('B'), area('C')].map(element => element.boundingBox()));
    assert.ok(Math.abs(a.width - all.width * 0.6) < 1);
    assert.ok(Math.abs(a.y - b.y) < 1 && Math.abs(a.y + a.height - c.y - c.height) < 1);
    assert.ok(a.height > b.height && a.height > c.height && b.x > a.x && c.y > b.y);
    const imageHeights = await area('A').locator('.ds-card .bo-thumb')
      .evaluateAll(images => images.map(image => Math.round(image.getBoundingClientRect().height)));
    assert.equal(new Set(imageHeights).size, 1);
  }
  await open('sample');
  await checkLayout();
  assert.equal(await area('A').getByText('已挑选', { exact: true }).count(), 4);
  assert.deepEqual(await receipt('可调节金属桌腿'), ['可调节金属桌腿', '¥90', '4', '¥360']);
  assert.ok((await amount()).includes('¥2,940～3,540'));
  assert.equal(await member('630001').locator('input').count(), 0);
  assert.equal(await member('630012').locator('.bo-fixed-quantity').innerText(), '1');
  await capture('editor-01-v2.png');
  await member(leg).locator('input').fill('6');
  await member(leg).locator('input').press('Tab');
  assert.deepEqual(await receipt('可调节金属桌腿'), ['可调节金属桌腿', '¥90', '6', '¥540']);
  await member('812041').locator('.t-input-number button').last().click();
  assert.deepEqual(await receipt('云白岩板伸缩餐桌'), ['云白岩板伸缩餐桌', '¥2,380～2,980', '2', '¥4,760～5,960']);
  assert.ok((await amount()).includes('¥5,500～6,700'));

  await open('new');
  assert.equal(await area('A').locator('.ds-picked').count(), 0);
  await capture('editor-01-v2-new.png');
  await card(leg).dragTo(area('B'), { sourcePosition: { x: 12, y: 16 }, targetPosition: { x: 45, y: 52 } });
  await member(leg).waitFor();
  assert.equal(await member(leg).locator('input').inputValue(), '1');
  assert.equal(await card(leg).locator('.ds-picked').innerText(), '已挑选');
  assert.equal(await card(leg).getAttribute('draggable'), 'false');
  await member(leg).locator('.ds-pull').dragTo(area('A'), { sourcePosition: { x: 6, y: 10 }, targetPosition: { x: 30, y: 16 } });
  assert.equal(await member(leg).count(), 0);
  assert.equal(await card(leg).locator('.ds-picked').count(), 0);
  assert.equal(await area('C').locator('tbody tr').filter({ hasText: '可调节金属桌腿' }).count(), 0);
  await card(leg).getByRole('button', { name: '挑选可调节金属桌腿' }).click();
  assert.deepEqual(await receipt('可调节金属桌腿'), ['可调节金属桌腿', '¥90', '1', '¥90']);
  await member(leg).getByLabel('移除可调节金属桌腿').click();
  assert.equal(await card(leg).locator('.ds-picked').count(), 0);

  await open('8');
  assert.equal(await area('A').locator('.ds-picked').count(), 10);
  await capture('editor-01-v2-edit.png');
  await form.getByRole('button', { name: '取消', exact: true }).click();
  await page.locator('tr[data-bundle="1"]').getByRole('button', { name: '编辑', exact: true }).click();
  await board.waitFor();
  assert.equal(await area('A').locator('.ds-picked').count(), 3);
  await card(leg).getByRole('button', { name: '挑选可调节金属桌腿' }).click();
  assert.equal(await member(leg).locator('input').inputValue(), '1');
  await form.getByRole('button', { name: '取消', exact: true }).click();
  await page.locator('main').getByRole('button', { name: '新增组合套装', exact: true }).click();
  await board.waitFor();
  assert.equal(await area('A').locator('.ds-picked').count(), 0);
  await open('3');
  assert.deepEqual(await receipt('桌架拆装'), ['桌架拆装', '缺价', '1', '—']);
  assert.ok((await amount()).includes('无组合价'));
  await page.setViewportSize({ width: 1455, height: 860 });
  await page.goto(source + '?v=01&rev=20&tab=all');
  await page.locator('tr[data-bundle="1"]').getByRole('button', { name: '编辑', exact: true }).click();
  await board.waitFor();
  await checkLayout();
  const chair = member('812019');
  await chair.locator('input').fill('5');
  await chair.getByRole('button', { name: '米白软包餐椅', exact: true }).click();
  const drawer = page.locator('.t-drawer__content-wrapper:visible');
  await drawer.waitFor();
  assert.equal(await drawer.locator('.detail-product-summary .product-name').innerText(), '米白软包餐椅');
  await page.keyboard.press('Escape');
  await board.waitFor();
  assert.equal(await chair.locator('input').inputValue(), '5');
  console.log('已核对 A 区 60% 全高、双向拖拽、当前套装标签、数量、小计与总价。');
}
