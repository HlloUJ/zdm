import { expect } from '@playwright/test';

export async function checkInteractions(page, address) {
  await page.goto(address + '?v=03');
  const main = page.locator('main');
  const query = main.getByPlaceholder('请输入商品名称/ID');
  async function search(keyword) {
    await query.fill(keyword);
    await main.getByRole('button', { name: '查询', exact: true }).click();
  }
  const row = id => main.locator('tr[data-bundle="' + id + '"]');
  await main.getByText('已停用（1）', { exact: true }).click();
  await expect(main.locator('tr[data-bundle]')).toHaveCount(1);
  await expect(row(6)).toBeVisible();
  await main.getByText('全部套装（6）', { exact: true }).click();
  await expect(main.locator('tr[data-bundle]')).toHaveCount(6);

  await search('餐');
  await expect(main.locator('.bh-hit')).toHaveCount(2);
  await search('1200');
  await expect(main.locator('.bh-hit')).toHaveCount(1);
  await expect(main.locator('.bh-hit header')).toContainText('812003');
  await expect(main.locator('.bh-hit-row')).toHaveCount(2);
  await search('五金');
  await expect(main.locator('.bh-hit-row')).toHaveCount(1);
  await expect(main.locator('.bh-hit-row')).toContainText('已删除');
  await search('黄铜');
  await expect(main.locator('.bh-hit header')).toContainText('黄铜拉手');
  await expect(main.getByText('暂无关联套装', { exact: true })).toBeVisible();
  await main.getByRole('button', { name: '重置', exact: true }).click();

  await row(1).getByText('编辑', { exact: true }).click();
  const dialog = page.locator('.t-dialog:visible');
  await dialog.locator('.bh-edit-line').filter({ hasText: '上门安装' }).getByText('移除').click();
  await dialog.getByRole('button', { name: '确认保存', exact: true }).click();
  await expect(dialog.getByRole('alert')).toHaveText('组合已存在');
  await dialog.getByRole('button', { name: '取消', exact: true }).click();
  await expect(row(1)).toContainText('上门安装');
  await row(1).getByText('编辑', { exact: true }).click();
  const quantity = dialog.locator('.bh-edit-line').filter({ hasText: '米白软包餐椅' }).locator('input');
  await quantity.fill('5');
  await quantity.blur();
  await dialog.getByRole('button', { name: '确认保存', exact: true }).click();
  await expect(row(1)).toContainText('¥3,900–4,300');

  await row(3).getByRole('button', { name: /更多套装操作/ }).click();
  await page.getByText('停用', { exact: true }).click();
  await dialog.getByRole('button', { name: '确认停用', exact: true }).click();
  await expect(row(3)).toContainText('已停用');
  await search('五金');
  await expect(main.getByText('暂无关联套装', { exact: true })).toBeVisible();

  await page.goto(address + '?v=04');
  await main.getByRole('button', { name: /查看明细，五金桌腿/ }).click();
  await expect(main.locator('.bh-detail')).toContainText('已删除');
  await expect(main.locator('.bh-detail')).toContainText('部分商品缺价，无组合价');
  await page.goto(address + '?v=05');
  await expect(row(1)).toHaveCount(3);
  await expect(row(1).first().locator('td[rowspan="3"]')).toHaveCount(3);
  console.log('已核对状态筛选、按商品搜索、无关联、成员失效、查重、调整数量、停用以及明细布局');
}

export async function checkSelectedPreview(page, address, hoverImage) {
  await page.goto(address + '?v=01');
  const main = page.locator('main[data-layout="01"]');
  const row = id => main.locator('tr[data-bundle="' + id + '"]');
  const switchTab = name => main.getByText(name, { exact: true }).click();
  await expect(page.getByText('组合套装管理', { exact: true })).toBeVisible();
  await expect(main.getByRole('columnheader', { name: '状态', exact: true })).toBeVisible();
  const products = row(8).locator('.bh-member--priced');
  await expect(products).toHaveCount(10);
  const first = products.first();
  const title = first.locator('.bh-product-name');
  await expect(title).toHaveText(/^.+\.\.\.$/);
  await expect(products.nth(1).locator('.bh-product-name')).toHaveText('米白软包餐椅');
  await expect(first.locator('.bh-unit-price')).toHaveText('¥2,380～2,980');
  await expect(products.nth(3).locator('.bh-unit-price')).toHaveText('¥28～48');
  await expect(products.nth(1).locator('.bh-unit-price')).toHaveText('¥360');
  await expect(products.locator('.bh-quantity + .t-tag')).toHaveText(['成','成','配','配','配','配','配','配','服','服']);
  const colors = await products.locator('.bh-quantity + .t-tag').evaluateAll(tags => tags.map(tag => getComputedStyle(tag).color));
  expect(new Set(colors).size).toBe(3);
  const lines = await products.evaluateAll(items => {
    const rows = new Map();
    for (const item of items) {
      const y = Math.round(item.getBoundingClientRect().top);
      rows.set(y, (rows.get(y) || 0) + 1);
      const label = item.querySelector('.bh-product-name');
      const badge = item.querySelector('.bh-quantity + .t-tag');
      if (label.getBoundingClientRect().width > parseFloat(getComputedStyle(label).maxInlineSize) + 1 ||
          badge.getBoundingClientRect().right > item.getBoundingClientRect().right + 1)
        throw Error('商品标题或标签超出该商品的展示宽度');
    }
    return [...rows.values()];
  });
  expect(lines.length).toBeGreaterThan(1);
  await title.hover();
  const bubble = page.getByText('云白岩板伸缩餐桌', { exact: true });
  await expect(bubble).toBeVisible();
  const trigger = await title.boundingBox();
  await expect.poll(async () => (await bubble.boundingBox())?.y || 0).toBeGreaterThanOrEqual(trigger.y + trigger.height - 1);
  await row(8).screenshot({ path: hoverImage, animations: 'disabled' });
  await page.mouse.move(0, 0);
  await expect(row(8).getByRole('button')).toHaveText(['编辑', '停用', '删除']);
  await expect(main.getByText('更多', { exact: true })).toHaveCount(0);
  await switchTab('仓库中（2）');
  await expect(row(6)).toBeVisible();
  await expect(row(6).getByRole('button', { name: '启用', exact: true })).toBeVisible();
  await switchTab('已上架（5）');
  await expect(row(8)).toBeVisible();
  await expect(row(6)).toHaveCount(0);
  await switchTab('回收站（1）');
  await expect(row(9)).toBeVisible();
  await switchTab('全部（7）');
  await expect(row(9)).toHaveCount(0);
  await row(8).getByRole('button', { name: '停用', exact: true }).click();
  await page.getByRole('button', { name: '确认停用' }).click();
  await expect(row(8).getByRole('button', { name: '启用', exact: true })).toBeVisible();
  await row(8).getByRole('button', { name: '删除', exact: true }).click();
  await page.getByRole('button', { name: '确认删除' }).click();
  await expect(row(8)).toHaveCount(0);
  await expect(main.getByText('全部（6）', { exact: true })).toBeVisible();
  await expect(main.getByText('已上架（4）', { exact: true })).toBeVisible();
  await switchTab('回收站（2）');
  await expect(row(8)).toBeVisible();
  console.log('01 首条套装自然换行：' + lines.join(' + ') + '。已核对价格、类型标签、下方气泡、侧栏、页签和行操作。');
}
