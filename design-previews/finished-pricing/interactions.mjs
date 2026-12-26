import assert from 'node:assert/strict';

export async function exercise({ page, open, settle }) {
  const text = value => page.getByText(value, { exact: true });
  const button = name => page.getByRole('button', { name, exact: true });
  const field = key => page.locator('[data-price="' + key + '"]');
  const amount = key => field(key).locator('.amount input');
  async function edit(input, value) {
    await input.fill(value);
    await input.press('Tab');
    await settle();
  }
  await open(1, false);
  for (let n = 2; n <= 5; n++) {
    await page.locator('.review-nav .t-radio-button').nth(n - 1).click();
    await page.locator('[data-design="' + n + '"]').waitFor();
  }
  await page.locator('.review-nav .t-radio-button').first().click();
  await page.locator('[data-design="1"]').waitFor();
  await settle();
  console.log('五版切换正常');
  await page.locator('.hero-photo').click();
  await page.locator('.zdm-media-preview img').waitFor();
  await page.keyboard.press('Escape');
  await page.locator('.zdm-media-preview img').waitFor({ state: 'hidden' });
  await text('查看商品详情').click();
  await page.locator('.detail-stack').waitFor();
  await page.keyboard.press('Escape');
  await page.locator('.detail-stack').waitFor({ state: 'hidden' });
  console.log('图片预览和商品详情正常');
  await text('待定价 4').click();
  await page.waitForFunction(() => document.querySelectorAll('[data-price]').length === 12);
  await edit(amount('2-b'), '2400');
  assert.match(await field('2-b').innerText(), /1\.50/);
  await text('已修改 1 个规格').waitFor();
  await page.locator('.savebar').getByText('取消').click();
  await page.waitForFunction(() => document.querySelector('[data-price="2-b"] input')?.value === '');
  await text('全部 12').click();
  await field('0-a').locator('.rate').click();
  await edit(page.locator('.rate-popup:visible input'), '1.60');
  assert.equal(await amount('0-a').inputValue(), '1920.00');
  await page.locator('.price-body h2').click();
  await page.locator('.switcher .t-switch').click();
  await page.locator('.spec-matrix .rate').first().waitFor({ state: 'hidden' });
  await field('0-a').locator('button.price-source-badge').click();
  await page.locator('.t-dialog:visible .t-dialog__footer .t-button--theme-primary').click();
  await page.waitForFunction(() => document.querySelector('[data-price="0-a"] .price-source-badge')?.textContent.trim() === '跟');
  assert.equal(await amount('0-a').inputValue(), '1560.00');
  console.log('待定价筛选、金额和系数换算、取消和跟随配置正常');
  await button('批量填写').click();
  await page.locator('.batch-fill-panel').waitFor();
  await page.locator('.batch-fill-panel').getByText('香槟金 U 形').click();
  await page.locator('.batch-fill-panel').getByText('1800 × 900').click();
  await text('已匹配 1 个规格').waitFor();
  await edit(page.locator('.fill-pair').nth(2).locator('input').first(), '1.50');
  await page.locator('.actions').getByText('确认保存').click();
  assert.equal(await amount('2-b').inputValue(), '2400.00');
  assert.equal(await amount('7-b').inputValue(), '');
  console.log('限定款式和尺寸的批量填写正常');
  await open(2);
  await page.locator('.strip button').nth(1).click();
  await text('哑黑梯形桌架').waitFor();
  assert.equal(await amount('4-guide').inputValue(), '3300.00');
  await open(3);
  await button('下一个规格').click();
  await field('3-guide').waitFor();
  await button('上一个规格').click();
  await edit(amount('2-b'), '2360');
  await text('760.00').waitFor();
  await open(4);
  await page.locator('.tier-line').getByText('B级门店').click();
  await field('2-b').waitFor();
  assert.equal(await amount('0-b').inputValue(), '1800.00');
  await open(5);
  await field('2-guide').locator('.priced-value').click();
  await amount('2-guide').waitFor();
  assert.equal(await page.locator('.peer').count(), 24);
  await page.locator('.switcher .t-switch').click();
  await page.locator('.peer').first().waitFor({ state: 'hidden' });
  for (const [key, value] of Object.entries({ '2-b': '2400', '6-a': '1950', '7-a': '2210', '7-b': '2550', '11-guide': '5850' })) {
    await edit(amount(key), value);
  }
  await page.locator('.savebar').getByText('确认保存').click();
  await text('待定价 0').waitFor();
  console.log('款式选择、逐项核价、级别切换、参考行和内存保存正常');
}
