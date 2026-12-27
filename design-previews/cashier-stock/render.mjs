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
  const over = ['已超可售数'];
  const suffix = id => line(id).locator('.stock-suffix');
  const blockedTip = '该商品不允许超卖';
  const allowedTip = '该商品允许超卖，但超出部分需要供应链采购，可能影响发货时效，请与客户确认后下单！';
  const missingTip = '该商品允许超卖，但目前无货，供应链正在抓紧采购，可能影响发货时效，请与客户确认后下单！';
  await line('c1').waitFor();
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].map(img => img.decode()));
    await Promise.all(document.getAnimations().filter(a => a.effect?.getTiming().iterations === 1).map(a => a.finished));
  });
  await page.mouse.move(2, 2);
  const shot = await page.screenshot({ animations: 'disabled', path: fileURLToPath(new URL('review/04.png', import.meta.url)) });
  console.log('04.png', shot.length, 'bytes', page.viewportSize(), browser.version());

  async function checkTooltip(id, text, capture) {
    const target = line(id).locator('.stock-hint__trigger');
    await target.hover();
    const tip = page.locator('.cashier-stock-tooltip .stock-hint__detail:visible');
    await tip.waitFor();
    assert.equal(await tip.textContent(), text);
    const cursors = await target.evaluate(el => [el, el.querySelector('.t-icon'), el.querySelector('span')]
      .map(node => getComputedStyle(node).cursor));
    assert.deepEqual(cursors, ['default', 'default', 'default'], '提示文字与图标应显示普通箭头');
    const metrics = await tip.evaluate(el => {
      const style = getComputedStyle(el);
      const range = document.createRange();
      range.selectNodeContents(el);
      const rows = Array.from(range.getClientRects()).map(rect => rect.width);
      return { size: style.fontSize, leading: style.lineHeight, width: el.getBoundingClientRect().width, rows };
    });
    assert.equal(metrics.size, '12px');
    assert.equal(metrics.leading, '20px');
    assert.equal(metrics.rows.length, text === blockedTip ? 1 : 2);
    for (const rowWidth of metrics.rows.slice(0, -1)) {
      assert.ok(metrics.width - rowWidth < parseFloat(metrics.size) + 1, '非末行不应提前换行');
    }
    if (capture) console.log(capture, metrics);
    await tip.evaluate(async node => {
      await Promise.all(node.closest('.cashier-stock-tooltip').getAnimations({ subtree: true })
        .filter(a => a.effect?.getTiming().iterations === 1).map(a => a.finished));
    });
    const anchor = await target.boundingBox();
    const popup = await tip.boundingBox();
    assert.ok(popup.y >= anchor.y + anchor.height, '气泡必须在文案下方');
    assert.ok(popup.y + popup.height < page.viewportSize().height && popup.x > 0
      && popup.x + popup.width <= page.viewportSize().width, '气泡必须完整可见');
    assert.ok(popup.x < anchor.x + anchor.width && popup.x + popup.width > anchor.x, '气泡应与触发文字对齐');
    if (capture) {
      const row = await line(id).boundingBox();
      const x = Math.floor(row.x - 10);
      const y = Math.floor(row.y - 2);
      const height = Math.ceil(popup.y + popup.height - y + 22);
      await page.screenshot({ animations: 'disabled',
        path: fileURLToPath(new URL('review/04-' + capture + '.png', import.meta.url)),
        clip: { x, y, width: Math.ceil(row.width + 20), height } });
    }
    await page.mouse.move(2, 2);
    await tip.waitFor({ state: 'hidden' });
  }

  async function checkLayout() {
    const clipped = await page.locator('.stock-price,.stock-price .number,.stock-label,.stock-hint,.cashier-order-line,.stock-suffix,.cashier-order-line__quantity .t-input')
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
  const sizing = await line('c5').locator('.cashier-order-line__quantity').evaluate(el => {
    const bounds = selector => el.querySelector(selector).getBoundingClientRect();
    const rect = bounds('.t-input'), input = bounds('input'), suffix = bounds('.stock-suffix');
    return { width: rect.width, input: input.width, suffix: suffix.width,
      inside: input.right <= suffix.x + 1 && suffix.right <= rect.right, left: suffix.x - rect.x };
  });
  console.log('数量框宽度', sizing.width);
  assert.ok(sizing.width > 40 && sizing.inside && Math.abs(sizing.left - sizing.width / 2) < 4);
  for (const [id, qty, stock] of [['c4','1','1'], ['c5','1','3'], ['f4','2','1'], ['c1','1','0']]) {
    assert.equal(await field(id).inputValue(), qty);
    assert.equal(await suffix(id).innerText(), '/' + stock);
    assert.equal(await suffix(id).evaluate(el => el.isContentEditable), false);
    assert.equal(await field(id).count(), 1);
  }
  await checkTooltip('c4', blockedTip, 'limit');
  await checkTooltip('f4', allowedTip, 'over');
  assert.deepEqual(await hint('c1'), ['缺货']);
  await checkTooltip('c1', missingTip, 'missing');
  await page.setViewportSize({ width: 1745, height: 860 });
  await checkLayout();
  await checkTooltip('c4', blockedTip);
  await checkTooltip('f4', allowedTip);
  await checkTooltip('c1', missingTip);
  await page.setViewportSize({ width: 1184, height: 860 });
  assert.equal(await page.locator('[data-catalog-spec]').count(), 14);
  assert.equal(await card('c9').count() + await card('f7').count(), 0);
  for (const id of ['c2', 'f2']) {
    assert.ok(await card(id).isVisible());
    assert.equal(await card(id).locator('.stock-unavailable').innerText(), '不可售');
    assert.equal(await card(id).getAttribute('aria-disabled'), 'true');
    assert.equal(await card(id).getAttribute('draggable'), 'false');
    assert.equal(await card(id).getAttribute('tabindex'), null);
    await card(id).dispatchEvent('keydown', { key: 'Enter' });
    assert.equal(await line(id).count(), 0);
  }
  assert.ok(await field('c4').isDisabled());
  assert.deepEqual(await hint('c4'), at);
  assert.ok(await field('c5').isEnabled());
  assert.deepEqual(await hint('c5'), []);
  assert.deepEqual(await hint('f4'), over);
  await field('c5').fill('3');
  await field('c5').blur();
  assert.equal(await field('c5').inputValue(), '3');
  assert.equal(await suffix('c5').innerText(), '/3');
  assert.deepEqual(await hint('c5'), at);
  await checkTooltip('c5', allowedTip);
  await increase('c5');
  assert.deepEqual(await hint('c5'), over);
  assert.equal(await field('c5').inputValue(), '4');
  assert.equal(await suffix('c5').innerText(), '/3');
  await checkTooltip('c5', allowedTip);
  await decrease('c5');
  assert.deepEqual(await hint('c5'), at);
  await decrease('c5');
  assert.deepEqual(await hint('c5'), []);
  await decrease('c5');
  assert.equal(await field('c5').inputValue(), '1');
  assert.equal(await suffix('c5').innerText(), '/3');
  await decrease('f4');
  assert.deepEqual(await hint('f4'), at);
  await increase('f4');
  assert.deepEqual(await hint('f4'), over);
  await line('c1').press('Delete');
  assert.equal(await line('c1').count(), 0);
  for (const id of ['c1', 'f1']) {
    assert.equal(await card(id).locator('.stock-tag').innerText(), '缺货');
    assert.equal(await card(id).getAttribute('draggable'), 'true');
    if (id === 'c1') await card(id).dragTo(page.locator('.ds-members-pane'));
    else await card(id).press('Enter');
    await line(id).waitFor();
    assert.deepEqual(await hint(id), ['缺货']);
    await checkTooltip(id, missingTip);
    await increase(id);
    assert.deepEqual(await hint(id), ['缺货']);
    assert.equal(await field(id).inputValue(), '2');
    assert.equal(await suffix(id).innerText(), '/0');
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
  for (const width of [1024, 1440, 1184, 1745]) {
    await page.setViewportSize({ width, height: 860 });
    await checkLayout();
  }
  assert.deepEqual(errors, []);
  console.log('已核对两类规格、删除隐藏、零库存、拖放和键盘、达限锁定、超卖增减、可售数只读、缺货优先级、三种下方气泡的文案、位置、次级字体、自然换行及箭头光标、四个视口及离线运行。');
} finally {
  await browser.close();
}
