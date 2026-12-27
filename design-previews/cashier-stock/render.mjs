import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({
    viewport: { width: 1184, height: 860 }, deviceScaleFactor: 1.5, locale: 'zh-CN', reducedMotion: 'reduce',
  });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => { if (/^https?:/.test(request.url())) errors.push(request.url()); });
  await page.context().setOffline(true);
  page.setDefaultTimeout(4000);
  await page.goto(new URL('./review/index.html', import.meta.url).href);

  const card = id => page.locator('[data-catalog-spec="' + id + '"]');
  const line = id => page.locator('[data-order-line="' + id + '"]');
  const field = id => line(id).locator('input');
  const increase = id => line(id).locator('.cashier-order-line__quantity button').last().click();
  const decrease = id => line(id).locator('.cashier-order-line__quantity button').first().click();
  const hint = id => line(id).locator('.stock-hint').allTextContents();
  const at = ['已达可售数'];
  const over = ['已超过可售数，可能会影响发货时效'];
  await line('f4').waitFor();
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].map(img => img.decode()));
    await Promise.all(document.getAnimations().filter(a => a.effect?.getTiming().iterations === 1).map(a => a.finished));
  });
  await page.mouse.move(2, 2);
  const shot = await page.screenshot({ animations: 'disabled', path: fileURLToPath(new URL('review/01.png', import.meta.url)) });
  console.log('01.png', shot.length, 'bytes', page.viewportSize(), browser.version());

  async function checkLayout() {
    const clipped = await page.locator('.stock-price,.stock-price .number,.stock-tag,.stock-hint,.cashier-order-line')
      .evaluateAll(elements => elements.filter(node => node.scrollWidth > node.clientWidth + 1
        || node.getBoundingClientRect().right > innerWidth + 1).map(node => node.textContent.trim()));
    assert.deepEqual(clipped, [], '提示、价格或数量行发生横向裁切');
    assert.equal(await page.locator('.stock-hint').evaluateAll(nodes => nodes.every(node => {
      const quantity = node.parentElement.querySelector('.cashier-order-line__quantity').getBoundingClientRect();
      const hint = node.getBoundingClientRect();
      return hint.top >= quantity.bottom && Math.abs(hint.right - quantity.right) < 2;
    })), true);
  }
  await checkLayout();
  assert.equal(await page.locator('[data-catalog-spec]').count(), 14);
  assert.equal(await card('c9').count() + await card('f7').count(), 0);
  for (const id of ['c2', 'f2']) {
    assert.ok(await card(id).isVisible());
    assert.equal(await card(id).getAttribute('aria-disabled'), 'true');
    assert.equal(await card(id).getAttribute('draggable'), 'false');
    assert.equal(await card(id).getAttribute('tabindex'), null);
    await card(id).dispatchEvent('keydown', { key: 'Enter' });
    assert.equal(await line(id).count(), 0);
  }
  assert.ok(await field('c4').isDisabled());
  assert.deepEqual(await hint('c4'), at);
  assert.ok(await field('c5').isEnabled());
  assert.deepEqual(await hint('c5'), at);
  assert.deepEqual(await hint('f4'), over);
  await increase('c5');
  assert.deepEqual(await hint('c5'), over);
  await decrease('c5');
  assert.deepEqual(await hint('c5'), at);
  await decrease('c5');
  assert.deepEqual(await hint('c5'), []);
  await decrease('f4');
  assert.deepEqual(await hint('f4'), at);
  await increase('f4');
  assert.deepEqual(await hint('f4'), over);
  for (const id of ['c1', 'f1']) {
    assert.equal(await card(id).locator('.stock-tag').innerText(), '缺货');
    assert.equal(await card(id).getAttribute('draggable'), 'true');
    if (id === 'c1') await card(id).dragTo(page.locator('.ds-members-pane'));
    else await card(id).press('Enter');
    await line(id).waitFor();
    assert.deepEqual(await hint(id), over);
    assert.equal(await card(id).locator('.stock-tag').innerText(), '缺货');
    assert.equal(await card(id).getAttribute('draggable'), 'false');
    await line(id).press('Delete');
    assert.equal(await line(id).count(), 0);
    assert.equal(await card(id).getAttribute('draggable'), 'true');
  }
  await card('f5').press('Enter');
  assert.deepEqual(await hint('f5'), []);
  await increase('f5');
  assert.deepEqual(await hint('f5'), at);
  assert.ok(await field('f5').isDisabled());
  await line('f5').dragTo(page.locator('.ds-catalog-pane'));
  assert.equal(await line('f5').count(), 0);
  await card('f6').press('Enter');
  await line('f6').locator('.ds-grip').dragTo(page.locator('.ds-catalog-scroll'), { targetPosition: { x: 24, y: 12 } });
  assert.equal(await line('f6').count(), 0);
  for (const width of [1024, 1440]) {
    await page.setViewportSize({ width, height: 860 });
    await checkLayout();
  }
  assert.deepEqual(errors, []);
  console.log('已核对两类规格、删除隐藏、零库存、拖放和键盘、达限锁定、超卖增减、三个视口与离线运行。');
} finally {
  await browser.close();
}
