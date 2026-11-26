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

export async function checkSelectedPreview(page, address, { hoverImage, unavailableImage, recycleImage }) {
  await page.goto(address + '?v=01');
  const main = page.locator('main[data-layout="01"]');
  const row = id => main.locator('tr[data-bundle="' + id + '"]');
  const switchTab = name => main.getByText(name, { exact: true }).click();
  await expect(page.getByText('组合套装管理', { exact: true })).toBeVisible();
  await expect(main.getByRole('columnheader')).toHaveText(['套装成员 / 默认数量', '组合参考价', '状态', '操作']);
  const shelfTag = id => row(id).getByRole('cell').nth(2).locator('.t-tag');
  await expect(main.locator('tr[data-bundle] td:nth-child(3) .t-tag')).toHaveText([
    '已上架', '已上架', '已上架', '仓库中', '已上架', '已上架', '仓库中',
  ]);
  await expect(shelfTag(8)).toHaveClass(/t-tag--success/);
  await expect(shelfTag(3)).toHaveClass(/t-tag--default/);
  await expect(row(9)).toHaveCount(0);
  await expect(main.getByRole('button', { name: '新增组合套装', exact: true })).toBeVisible();
  await expect(main.getByRole('checkbox')).toHaveCount(0);
  await expect(main.getByText(/^(已删除|已停用|已启用)$/)).toHaveCount(0);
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
  const bubble = page.locator('.bh-full-name-tip:visible').getByText('云白岩板伸缩餐桌', { exact: true });
  await expect(bubble).toBeVisible();
  const trigger = await title.boundingBox();
  await expect.poll(async () => (await bubble.boundingBox())?.y || 0).toBeGreaterThanOrEqual(trigger.y + trigger.height - 1);
  await row(8).screenshot({ path: hoverImage, animations: 'disabled' });
  await page.mouse.move(0, 0);
  await expect(bubble).toBeHidden();
  const member = (id, name) => row(id).locator('.bh-member').filter({ has: page.locator('.bh-product-name', { hasText: name }) });
  const dimensions = await first.locator('.bh-product-name').evaluate(el => {
    const style = getComputedStyle(el);
    return [style.fontSize, style.lineHeight, style.fontWeight];
  });
  expect(dimensions).toEqual(['14px', '22px', '400']);
  for (const item of [first, products.nth(1)]) {
    await expect(item.locator('.bh-unit-price')).toHaveCSS('font-size', '12px');
    await expect(item.locator('.bh-unit-price')).toHaveCSS('line-height', '20px');
    await expect(item.locator('.bh-unit-price')).toHaveCSS('font-weight', '400');
  }
  for (const price of [row(8).locator('.bh-money'), row(4).locator('.bh-money')]) {
    await expect(price).toHaveCSS('font-size', dimensions[0]);
    await expect(price).toHaveCSS('font-weight', dimensions[2]);
  }
  expect(await row(3).locator('.bh-price-body').evaluate(note => note.getClientRects().length)).toBe(1);
  const tip = page.locator('.bh-unavailable-tip:visible');
  for (const [id, name, reason, area] of [
    [3, '桌架拆装', '该商品已删除', '.bh-thumb'],
    [3, '胡桃色', '该商品已删除', '.bh-product-name'],
    [4, '入户搬运', '该商品已停用', '.bh-unit-price'],
    [5, '羊毛毡脚垫', '该商品已删除', '.t-tag'],
  ]) {
    const item = member(id, name);
    await expect(item).toHaveClass(/bh-member--unavailable/);
    await expect(item.locator('.t-tag')).toHaveCount(1);
    const ink = await item.locator('.bh-product-name').evaluate(el => getComputedStyle(el).color);
    for (const part of ['.bh-unit-price', '.bh-quantity', '.t-tag', '.bh-thumb']) {
      await expect(item.locator(part)).toHaveCSS('color', ink);
    }
    await item.locator(area).hover();
    await expect(tip.getByText(reason, { exact: true })).toBeVisible();
    await expect(page.locator('.bh-full-name-tip:visible')).toHaveCount(0);
    if (name === '胡桃色') {
      await expect(tip).toContainText('胡桃色实木备用餐椅');
      await expect(item.locator('img')).toHaveCSS('filter', 'grayscale(1)');
    }
    if (name === '入户搬运') {
      await page.screenshot({ path: unavailableImage, animations: 'disabled' });
    }
    await page.mouse.move(0, 0);
    await expect(tip).toHaveCount(0);
  }
  const stopped = member(4, '入户搬运');
  await stopped.focus();
  await expect(tip).toHaveText('该商品已停用');
  await stopped.press('Escape');
  await expect(tip).toHaveCount(0);
  await stopped.blur();
  const enabled = member(4, '上门安装');
  await expect(enabled).not.toHaveClass(/bh-member--unavailable/);
  await expect(enabled.locator('.t-tag')).toHaveClass(/success/);
  await expect(row(3).getByRole('button')).toHaveText(['上架', '编辑', '删除']);
  const gap = await row(8).getByRole('button').evaluateAll(links => {
    const boxes = links.map(link => link.getBoundingClientRect());
    return [boxes[1].left - boxes[0].right, boxes[2].left - boxes[1].right];
  });
  expect(gap).toEqual([8, 8]);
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
  const query = main.getByPlaceholder('请输入商品名称/ID');
  async function searchFor(value) {
    await query.fill(value);
    await toolbar('查询').click();
  }
  await searchFor('云白岩板餐桌');
  await expect(main.locator('.bh-hit-row > .t-tag')).toHaveText(['已上架', '已上架', '仓库中']);
  await searchFor('812019');
  await expect(main.locator('.bh-hit-row > .t-tag')).toHaveText(['已上架', '已上架', '已上架', '已上架']);
  await searchFor('同城配送');
  await expect(main.locator('.bh-hit-row > .t-tag')).toHaveText(['已上架', '已上架', '仓库中']);
  await searchFor('720045');
  await expect(main.getByText('未找到匹配商品', { exact: true })).toBeVisible();
  await toolbar('重置').click();
  await toolbar('新增组合套装').click();
  await expect(dialog).toContainText('新增组合套装');
  await dialog.getByRole('button', { name: '取消', exact: true }).click();
  await expect(dialog).not.toBeVisible();
  await switchTab('仓库中（2）');
  const shelfColumn = main.getByRole('columnheader', { name: '状态', exact: true });
  await expect(shelfColumn).toHaveCount(0);
  await expect(row(6).getByRole('button')).toHaveText(['上架', '编辑', '删除']);
  await confirm(action(6, '上架'), '确认上架');
  await expect(row(6)).toHaveCount(0);
  await switchTab('全部（7）');
  await expect(shelfTag(6)).toHaveText('已上架');
  await switchTab('已上架（6）');
  await expect(shelfColumn).toHaveCount(0);
  await confirm(action(6, '下架'), '确认下架');
  await expect(row(6)).toHaveCount(0);
  await switchTab('仓库中（2）');

  await page.goto(address + '?v=01&tab=recycle');
  await expect(shelfColumn).toHaveCount(0);
  await expect(row(9).getByRole('button')).toHaveText(['放回仓库', '彻底删除']);
  await expect(toolbar('新增组合套装')).toHaveCount(0);
  await expect(main.locator('.toolbar-buttons button')).toHaveText(['批量放回仓库', '批量彻底删除', '清空回收站']);
  const bulkRestore = toolbar('批量放回仓库');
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
  await expect(main.getByText('已选 1 项', { exact: true })).toBeVisible();
  await page.mouse.move(0, 0);
  await page.screenshot({ path: recycleImage, animations: 'disabled' });
  await action(9, '放回仓库').click();
  await expect(dialog.getByText('是否放回仓库', { exact: true })).toBeVisible();
  await expect(dialog.locator('.zdm-admin-confirm-dialog__content')).toContainText('放回仓库。');
  await dialog.getByRole('button', { name: '确认放回仓库', exact: true }).click();
  await expect(dialog).not.toBeVisible();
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
  console.log('方案 01 已核对商品置灰与悬停提示、正文字体、上下架、按钮间距和回收站模拟操作。首条 10 款商品换行：' + lines.join(' + ') + '。');
}
