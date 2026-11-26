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

export async function checkSelectedPreview(page, address, hoverImage, recycleImage) {
  await page.goto(address + '?v=01');
  const main = page.locator('main[data-layout="01"]');
  const row = id => main.locator('tr[data-bundle="' + id + '"]');
  const switchTab = name => main.getByText(name, { exact: true }).click();
  await expect(page.getByText('组合套装管理', { exact: true })).toBeVisible();
  await expect(main.getByRole('columnheader')).toHaveText(['套装成员 / 默认数量', '组合参考价', '操作']);
  const products = row(8).locator('.bh-member--priced');
  await expect(products).toHaveCount(10);
  const first = products.first();
  const title = first.locator('.bh-product-name');
  await expect(title).toHaveText(/^.+\.\.\.$/);
  await expect(products.nth(1).locator('.bh-product-name')).toHaveText('米白软包餐椅');
  await expect(first.locator('.bh-unit-price')).toHaveText('¥2,380～2,980');
  await expect(products.nth(3).locator('.bh-unit-price')).toHaveText('¥28～48');
  await expect(products.nth(1).locator('.bh-unit-price')).toHaveText('¥360');
  const groups = row(8).locator('.bh-member-group');
  await expect(groups.locator('dt')).toHaveText(['成品现货', '配件', '服务']);
  await expect(groups.nth(0).locator('.bh-member')).toHaveCount(2);
  await expect(groups.nth(1).locator('.bh-member')).toHaveCount(6);
  await expect(groups.nth(2).locator('.bh-member')).toHaveCount(2);
  await expect(products.locator('.bh-source-status')).toHaveText([
    '已上架','已上架','仓库中','已上架','已上架','仓库中','已售完','已上架','启用','启用',
  ]);
  await expect(row(3).locator('.bh-source-status')).toHaveText(['仓库中', '删除']);
  await expect(row(4).locator('.bh-source-status')).toHaveText(['启用', '启用', '停用']);
  await expect(row(5).locator('.bh-source-status')).toHaveText(['已上架', '回收站']);
  const lines = await products.evaluateAll(items => {
    const rows = new Map();
    for (const item of items) {
      const y = Math.round(item.getBoundingClientRect().top);
      rows.set(y, (rows.get(y) || 0) + 1);
      const label = item.querySelector('.bh-product-name');
      const badge = item.querySelector('.bh-source-status');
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
  await expect(row(8).getByRole('button')).toHaveText(['下架', '编辑', '删除']);
  await expect(main.getByText('更多', { exact: true })).toHaveCount(0);
  const toolbar = name => main.getByRole('button', { name, exact: true });
  const action = (id, name) => row(id).getByRole('button', { name, exact: true });
  const dialog = page.locator('.t-dialog:visible');
  async function confirm(control, caption) {
    await control.click();
    await dialog.getByRole('button', { name: caption, exact: true }).click();
    await expect(dialog).not.toBeVisible();
  }
  await switchTab('仓库中（2）');
  await expect(row(6).getByRole('button')).toHaveText(['上架', '编辑', '删除']);
  await confirm(action(6, '上架'), '确认上架');
  await expect(row(6)).toHaveCount(0);
  await switchTab('已上架（6）');
  await expect(row(6).locator('.bh-source-status')).toHaveText(['已上架', '启用']);
  await confirm(action(6, '下架'), '确认下架');
  await expect(row(6)).toHaveCount(0);
  await switchTab('仓库中（2）');
  await expect(row(6).locator('.bh-source-status')).toHaveText(['已上架', '启用']);

  await page.goto(address + '?v=01&tab=recycle');
  await expect(row(9).getByRole('button')).toHaveText(['返回仓库', '彻底删除']);
  const bulkRestore = toolbar('批量返回仓库');
  const bulkPurge = toolbar('批量彻底删除');
  const clear = toolbar('清空回收站');
  await expect(bulkRestore).toBeDisabled();
  await expect(bulkPurge).toBeDisabled();
  await expect(clear).toBeEnabled();
  async function selectRow(id) {
    await row(id).locator('.t-checkbox__input').click();
    await expect(row(id).getByRole('checkbox')).toBeChecked();
  }
  await selectRow(9);
  await expect(bulkRestore).toBeEnabled();
  await expect(bulkPurge).toBeEnabled();
  await page.screenshot({ path: recycleImage, animations: 'disabled' });
  await confirm(action(9, '返回仓库'), '确认放回仓库');
  await expect(clear).toBeDisabled();

  await switchTab('仓库中（3）');
  for (const id of [3, 6, 9]) await confirm(action(id, '删除'), '确认删除');
  await switchTab('回收站（3）');
  await selectRow(6);
  await selectRow(9);
  await confirm(bulkRestore, '确认批量放回仓库');
  await expect(row(3)).toBeVisible();
  await expect(bulkRestore).toBeDisabled();
  await switchTab('仓库中（2）');
  for (const id of [6, 9]) await confirm(action(id, '删除'), '确认删除');
  await switchTab('回收站（3）');
  await selectRow(3);
  await selectRow(6);
  await confirm(bulkPurge, '确认批量彻底删除');
  await expect(main.locator('tr[data-bundle]')).toHaveCount(1);
  await confirm(action(9, '彻底删除'), '确认彻底删除');
  await expect(clear).toBeDisabled();
  await expect(main.getByText('全部（5）', { exact: true })).toBeVisible();

  await page.goto(address + '?v=01&tab=warehouse');
  await confirm(action(3, '删除'), '确认删除');
  await switchTab('回收站（2）');
  await main.getByPlaceholder('请输入商品名称/ID').fill('五金');
  await toolbar('查询').click();
  await expect(main.locator('tr[data-bundle]')).toHaveCount(1);
  await clear.click();
  await expect(dialog).toContainText('全部 2 套');
  await dialog.getByRole('button', { name: '取消', exact: true }).click();
  await expect(row(3)).toBeVisible();
  await confirm(clear, '确认清空回收站');
  await expect(main.getByText('回收站（0）', { exact: true })).toBeVisible();
  await expect(main.getByText('全部（6）', { exact: true })).toBeVisible();
  console.log('01 已核对三类商品分组、商品来源与服务状态、上下架计数，以及回收站的选中项和全部操作。');
}
