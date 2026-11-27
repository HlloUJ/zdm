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

export async function checkSelectedPreview(page, address, { hoverImage, missingPriceImage, unavailableImage, recycledProductImage, recycleImage, confirmationImage, productDetailImage, emptySearchImage, searchResultsImage }) {
  await page.goto(address + '?v=01');
  const main = page.locator('main[data-layout="01"]');
  const row = id => main.locator('tr[data-bundle="' + id + '"]');
  const rowActions = id => row(id).locator('.bh-shelf-actions').getByRole('button');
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
  const firstGrid = row(8).locator('.bh-members-row.bh-priced-grid');
  const memberNames = container => container.locator('.bh-product-name').evaluateAll(items =>
    items.map(item => item.getAttribute('aria-label')));
  await expect(main.locator('tbody').getByText(/^(成品现货|配件|服务)$/)).toHaveCount(0);
  expect(await memberNames(firstGrid)).toEqual([
    '云白岩板伸缩餐桌', '米白软包餐椅', '可调节金属桌腿', '亚麻编织隔热餐垫', '硅胶静音椅脚套',
    '桌面防滑定位垫', '透明防撞护角', '备用安装螺丝包', '同城配送', '上门安装',
  ]);
  const mixedNames = ['胡桃色实木备用餐椅', '五金桌腿', '桌架拆装'];
  expect(await memberNames(row(3))).toEqual(mixedNames);
  const products = firstGrid.locator(':scope > .bh-member--priced');
  await expect(products).toHaveCount(10);
  const measureBundle = locator => locator.evaluate(element => {
    const origin = element.getBoundingClientRect();
    return Array.from(element.querySelectorAll('td, .bh-member, .bh-thumb'), item => {
      const box = item.getBoundingClientRect();
      return [box.left - origin.left, box.top - origin.top, box.width, box.height].map(Math.round);
    });
  });
  const diningLayout = await measureBundle(row(8));
  const first = products.first();
  const title = first.locator('.bh-product-name');
  await expect(title).toHaveText(/^.+\.\.\.$/);
  await expect(products.nth(1).locator('.bh-product-name')).toHaveText('米白软包餐椅');
  await expect(first.locator('.bh-unit-price')).toHaveText('¥2,380～2,980');
  await expect(products.nth(3).locator('.bh-unit-price')).toHaveText('¥28～48');
  await expect(products.nth(1).locator('.bh-unit-price')).toHaveText('¥360');
  await expect(main.locator('.bh-member .t-tag')).toHaveCount(0);
  const lines = await products.evaluateAll(items => {
    const rows = new Map();
    for (const item of items) {
      const y = Math.round(item.getBoundingClientRect().top);
      rows.set(y, (rows.get(y) || 0) + 1);
      const label = item.querySelector('.bh-product-name');
      const quantity = item.querySelector('.bh-quantity');
      if (label.getBoundingClientRect().width > parseFloat(getComputedStyle(label).maxInlineSize) + 1 ||
          quantity.getBoundingClientRect().right > item.getBoundingClientRect().right + 1)
        throw Error('商品名称或数量超出该商品的展示宽度');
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
  const missingPrice = row(3).getByText('无组合价', { exact: true });
  const missingReason = page.getByText('部分商品缺价', { exact: true });
  await expect(missingPrice).toBeVisible();
  await expect(missingReason).toBeHidden();
  await missingPrice.hover();
  await expect(missingReason).toBeVisible();
  await page.screenshot({ path: missingPriceImage, animations: 'disabled' });
  await page.mouse.move(0, 0);
  await expect(missingReason).toBeHidden();
  await missingPrice.focus();
  await expect(missingReason).toBeVisible();
  await missingPrice.press('Escape');
  await expect(missingReason).toBeHidden();
  await missingPrice.blur();
  const tip = page.locator('.bh-unavailable-tip:visible');
  for (const [id, name, reason, area] of [
    [3, '桌架拆装', '该商品已删除', '.bh-thumb'],
    [3, '胡桃色', '该商品已删除', '.bh-product-name'],
    [4, '入户搬运', '该商品已停用', '.bh-unit-price'],
    [5, '羊毛毡脚垫', '该商品已放入回收站', '.bh-quantity'],
  ]) {
    const item = member(id, name);
    await expect(item).toHaveClass(/bh-member--unavailable/);
    await expect(item.locator('.bh-product-name')).toHaveCSS('text-decoration-line', 'line-through');
    await expect(item.locator('.t-tag')).toHaveCount(0);
    const ink = await item.locator('.bh-product-name').evaluate(el => getComputedStyle(el).color);
    for (const part of ['.bh-unit-price', '.bh-quantity', '.bh-thumb']) {
      await expect(item.locator(part)).toHaveCSS('color', ink);
      await expect(item.locator(part)).toHaveCSS('text-decoration-line', 'none');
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
    if (name === '羊毛毡脚垫') {
      await expect(item.locator('.bh-product-name')).toHaveAttribute('aria-description', reason);
      await page.screenshot({ path: recycledProductImage, animations: 'disabled' });
    }
    await page.mouse.move(0, 0);
    await expect(tip).toHaveCount(0);
  }
  const stopped = member(4, '入户搬运').locator('.bh-product-name');
  await stopped.focus();
  await expect(tip).toHaveText('该商品已停用');
  await stopped.press('Escape');
  await expect(tip).toHaveCount(0);
  await stopped.blur();
  const enabled = member(4, '上门安装');
  await expect(enabled).not.toHaveClass(/bh-member--unavailable/);
  await expect(enabled.locator('.bh-product-name')).toHaveCSS('text-decoration-line', 'none');
  await expect(rowActions(3)).toHaveText(['上架', '编辑', '删除']);
  const originalViewport = page.viewportSize();
  for (const viewport of [originalViewport, { width: 1455, height: 860 }, { width: 1694, height: 860 }]) {
    await page.setViewportSize(viewport);
    const packed = await firstGrid.evaluate(grid => {
      const columns = getComputedStyle(grid).gridTemplateColumns.split(' ').length;
      const tiles = Array.from(grid.children, item => item.getBoundingClientRect());
      const right = grid.getBoundingClientRect().right;
      return columns >= 3 && tiles.every((tile, i) =>
        Math.abs(tile.left - tiles[i % columns].left) < 1 &&
        Math.abs(tile.top - tiles[i - i % columns].top) < 1 && tile.right <= right + 1);
    });
    expect(packed, viewport.width + 'px 商品连续排满一行后换行').toBe(true);
    const actionsFit = await main.locator('tr .bh-shelf-actions').evaluateAll(groups => groups.every(group => {
      const cell = group.closest('td').getBoundingClientRect();
      const boxes = Array.from(group.querySelectorAll('.t-link'), link => link.getBoundingClientRect());
      return boxes.length === 3 && boxes[0].left >= cell.left && boxes[2].right <= cell.right + 1 &&
        boxes.every((box, i) => i === 0 || (Math.abs(box.top - boxes[0].top) < 1 &&
          Math.abs(box.left - boxes[i - 1].right - 8) < 1));
    }));
    expect(actionsFit, viewport.width + 'px 行操作的间距和可见区域').toBe(true);
  }
  await page.setViewportSize(originalViewport);
  await expect(rowActions(8)).toHaveText(['下架', '编辑', '删除']);
  await expect(main.getByText('更多', { exact: true })).toHaveCount(0);
  const toolbar = name => main.getByRole('button', { name, exact: true });
  const action = (id, name) => row(id).getByRole('button', { name, exact: true });
  const dialog = page.locator('.t-dialog:visible');
  const drawer = page.locator('.t-drawer__content-wrapper:visible');
  async function checkStockDetail(expectedName, expectedKind) {
    await expect(drawer.locator('.t-drawer__header')).toContainText('商品详情');
    await expect(drawer.locator('.detail-product-summary .product-name')).toHaveText(expectedName);
    await expect(drawer.locator('.detail-media-layout')).toHaveCSS('display', 'grid');
    await expect(drawer.getByText('基础信息', { exact: true })).toBeVisible();
    await expect(drawer.getByText(expectedKind, { exact: true })).toBeVisible();
    await expect(drawer.locator('.selection-sales-table').getByRole('columnheader')).toHaveText(['商品规格', '价格', '可供库存']);
    await expect(drawer.getByText('已加入门店', { exact: true })).toBeHidden();
    await expect(drawer.getByText(/已加入选品清单/)).toBeHidden();
    await expect(drawer.getByRole('button', { name: '加入清单' })).toHaveCount(0);
  }
  async function closeDrawer() {
    await page.keyboard.press('Escape');
    await expect(drawer).toBeHidden();
  }
  await first.locator('.bh-thumb').click();
  await checkStockDetail('云白岩板伸缩餐桌', '成品现货');
  await expect(drawer.locator('.detail-price-row .price')).toHaveText('¥ 2,380 – 2,980');
  await expect(drawer.getByRole('cell', { name: '¥ 2,380', exact: true })).toBeVisible();
  await expect(drawer.getByRole('cell', { name: '¥ 2,980', exact: true })).toBeVisible();
  const gallery = drawer.getByLabel('商品媒体缩略图');
  const stageImage = drawer.locator('.media-stage img');
  const secondSource = await gallery.getByLabel('查看商品图片2').locator('img').getAttribute('src');
  await gallery.getByLabel('查看商品图片2').click();
  await expect.poll(async () => (await stageImage.getAttribute('src')) === secondSource).toBe(true);
  await gallery.getByLabel('查看商品图片1').click();
  await expect.poll(async () => (await stageImage.getAttribute('src')) !== secondSource).toBe(true);
  await expect(stageImage).toHaveAttribute('alt', '云白岩板伸缩餐桌');
  await expect(drawer.getByText('图文描述', { exact: true })).toBeVisible();
  await page.mouse.move(0, 0);
  await page.screenshot({ path: productDetailImage, animations: 'disabled' });
  await drawer.locator('.selection-description').getByRole('button').click();
  await expect(dialog.getByText('商品媒体', { exact: true })).toBeVisible();
  await expect(dialog.getByRole('img', { name: '商品图片' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(drawer).toBeVisible();
  await closeDrawer();
  await products.nth(3).getByRole('button', { name: '亚麻编织隔热餐垫' }).press('Enter');
  await checkStockDetail('亚麻编织隔热餐垫', '配件');
  await expect(drawer.getByText('暂无商品媒体', { exact: true })).toBeVisible();
  await closeDrawer();
  await member(5, '羊毛毡脚垫').locator('.bh-product-name').click();
  await checkStockDetail('羊毛毡脚垫', '配件');
  await closeDrawer();
  await products.getByRole('button', { name: '透明防撞护角', exact: true }).click();
  await checkStockDetail('透明防撞护角', '配件');
  await expect(drawer.getByText('已售完', { exact: true })).toBeVisible();
  await closeDrawer();
  await member(3, '胡桃色').locator('.bh-product-name').click();
  const deletedNotice = page.getByText('该商品已删除，无法查看详情', { exact: true });
  await expect(deletedNotice).toBeVisible();
  await expect(drawer).toBeHidden();
  await expect(deletedNotice).toBeHidden();
  for (const [id, name] of [[4, '上门安装'], [4, '入户搬运'], [3, '桌架拆装']]) {
    const service = member(id, name);
    await expect(service.getByRole('button')).toHaveCount(0);
    await service.locator('.bh-product-name').click();
    await expect(dialog).toBeHidden();
    await expect(drawer).toBeHidden();
  }
  async function confirm(control, caption) {
    await control.click();
    await dialog.getByRole('button', { name: caption, exact: true }).click();
    await expect(dialog).not.toBeVisible();
  }
  async function checkBundleDialog(id, label, prompt, accept, { capture, savedOrder } = {}) {
    const members = await row(id).locator('.bh-member--priced').evaluateAll(items => items.map(item => ({
      name: item.querySelector('.bh-product-name').getAttribute('aria-label'),
      quantity: item.querySelector('.bh-quantity').textContent,
      inactive: item.classList.contains('bh-member--unavailable'),
    })));
    if (savedOrder) {
      expect(members.map(item => item.name).sort()).toEqual([...savedOrder].sort());
      members.sort((left, right) => savedOrder.indexOf(left.name) - savedOrder.indexOf(right.name));
    }
    await action(id, label).click();
    await expect(dialog.getByText('是否' + label + '该组合套装？', { exact: true })).toBeVisible();
    const message = dialog.locator('.bh-confirm-message');
    const list = dialog.getByRole('list', { name: '套装商品清单' });
    await expect(message).toHaveText(prompt);
    await expect(list.locator('li > :first-child')).toHaveText(members.map(item => item.name));
    await expect(list.locator('.bh-quantity')).toHaveText(members.map(item => item.quantity));
    await expect(list.locator('.bh-inactive-name')).toHaveText(members.filter(item => item.inactive).map(item => item.name));
    const promptBox = await message.boundingBox();
    expect((await list.boundingBox()).y).toBeGreaterThanOrEqual(promptBox.y + promptBox.height);
    await expect(dialog.getByRole('button', { name: '确认' + label, exact: true })).toBeVisible();
    if (capture) {
      await dialog.screenshot({ path: confirmationImage, animations: 'disabled' });
      await list.getByRole('button', { name: '云白岩板伸缩餐桌', exact: true }).click();
      await checkStockDetail('云白岩板伸缩餐桌', '成品现货');
      await expect(dialog).toBeHidden();
      await closeDrawer();
      await expect(message).toHaveText(prompt);
    }
    await dialog.getByRole('button', { name: accept ? '确认' + label : '取消', exact: true }).click();
    await expect(dialog).not.toBeVisible();
  }
  await checkBundleDialog(8, '下架', '下架后，该组合套装将移至「仓库中」，可再次上架。', false, { capture: true });
  await checkBundleDialog(3, '删除', '删除后，该组合套装将移至「回收站」，可从回收站放回仓库。', false, {
    savedOrder: ['五金桌腿', '桌架拆装', '胡桃色实木备用餐椅'],
  });
  await action(5, '下架').click();
  await expect(dialog.getByRole('button', { name: '羊毛毡脚垫', exact: true })).toHaveAttribute('title', '该商品已放入回收站');
  await dialog.getByRole('button', { name: '取消', exact: true }).click();
  const query = main.getByPlaceholder('请输入商品名称/ID');
  async function searchFor(value) {
    await query.fill(value);
    await toolbar('查询').click();
  }
  const summaries = main.locator('.bh-hit-summary');
  const resultTags = main.locator('tr[data-bundle] td:nth-child(3) .t-tag');
  const resultTabs = main.locator('.t-tabs__nav-item');
  await searchFor('五金桌腿');
  expect(await memberNames(row(3))).toEqual(mixedNames);
  await searchFor('云白岩板餐桌');
  await expect(resultTags).toHaveText(['已上架', '已上架', '仓库中']);
  await summaries.getByRole('button', { name: '云白岩板餐桌', exact: true }).click();
  await checkStockDetail('云白岩板餐桌', '成品现货');
  await closeDrawer();
  await expect(query).toHaveValue('云白岩板餐桌');
  await switchTab('仓库中（2）');
  await expect(query).toHaveValue('云白岩板餐桌');
  await expect(summaries).toContainText('1 套关联');
  await expect(main.locator('tr[data-bundle]')).toHaveCount(1);
  await expect(rowActions(6)).toHaveText(['上架', '编辑', '删除']);
  await expect(main.getByRole('columnheader', { name: '状态', exact: true })).toHaveCount(0);
  await switchTab('全部（7）');
  await searchFor('812019');
  await expect(resultTags).toHaveText(['已上架', '已上架', '已上架', '已上架']);
  await searchFor('米白软包餐椅');
  const highlighted = main.locator('.bh-member--search-match');
  await expect(highlighted.locator('.bh-product-name')).toHaveText(Array(4).fill('米白软包餐椅'));
  await expect(resultTabs).toHaveText(['全部（7）', '仓库中（2）', '已上架（5）', '回收站（1）']);
  await expect(summaries).toContainText('4 套关联');
  await expect(main.getByRole('columnheader')).toHaveText(['套装成员 / 默认数量', '组合参考价', '状态', '操作']);
  await expect(products).toHaveCount(10);
  expect(await measureBundle(row(8))).toEqual(diningLayout);
  await expect(main.locator('.bh-pagination')).toContainText('共 1 款商品');
  await page.mouse.move(0, 0);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: searchResultsImage, animations: 'disabled' });
  await switchTab('已上架（5）');
  await expect(query).toHaveValue('米白软包餐椅');
  await expect(main.locator('tr[data-bundle]')).toHaveCount(4);
  await expect(rowActions(8)).toHaveText(['下架', '编辑', '删除']);
  await switchTab('回收站（1）');
  await expect(query).toHaveValue('米白软包餐椅');
  await expect(rowActions(9)).toHaveText(['放回仓库', '彻底删除']);
  await expect(toolbar('批量放回仓库')).toBeDisabled();
  await switchTab('全部（7）');
  await searchFor('餐');
  await expect(summaries).toHaveCount(4);
  await expect(main.locator('tr[data-bundle="8"]')).toHaveCount(3);
  expect(await memberNames(row(8).locator('.bh-member--search-match'))).toEqual(['米白软包餐椅', '云白岩板伸缩餐桌', '亚麻编织隔热餐垫']);
  await searchFor('同城配送');
  await expect(resultTags).toHaveText(['已上架', '已上架', '仓库中']);
  await searchFor('720045');
  const tableEmpty = main.locator('tbody .t-table__empty');
  await expect(tableEmpty).toHaveText('暂无商品');
  await searchFor('史蒂夫');
  await expect(main.getByRole('columnheader')).toHaveText(['套装成员 / 默认数量', '组合参考价', '状态', '操作']);
  await expect(main.locator('tr[data-bundle]')).toHaveCount(0);
  await expect(main.locator('.bh-pagination')).toContainText('共 0 款商品');
  await expect(toolbar('新增组合套装')).toBeVisible();
  await expect(query).toHaveValue('史蒂夫');
  await expect(tableEmpty).toBeVisible();
  for (const tab of ['仓库中（2）', '已上架（5）']) {
    await switchTab(tab);
    await expect(tableEmpty).toHaveText('暂无商品');
    await expect(main.getByRole('columnheader')).toHaveText(['套装成员 / 默认数量', '组合参考价', '操作']);
  }
  await switchTab('回收站（1）');
  await expect(tableEmpty).toHaveText('暂无组合套装');
  await expect(main.locator('.bh-pagination')).toContainText('共 0 套');
  await expect(toolbar('批量放回仓库')).toBeDisabled();
  await page.goto(address + '?v=01&tab=all&q=' + encodeURIComponent('史蒂夫'));
  await expect(tableEmpty).toHaveText('暂无商品');
  await expect(query).toHaveValue('史蒂夫');
  await page.mouse.move(0, 0);
  await page.screenshot({ path: emptySearchImage, animations: 'disabled' });
  await searchFor('黄铜拉手');
  await expect(summaries).toContainText('黄铜拉手');
  await expect(main.getByText('暂无关联套装', { exact: true })).toBeVisible();
  await toolbar('重置').click();
  await expect(query).toHaveValue('');
  await expect(highlighted).toHaveCount(0);
  await expect(main.locator('tr[data-bundle]')).toHaveCount(7);
  await action(1, '编辑').click();
  const chairLine = dialog.locator('.bh-edit-line').filter({ hasText: '米白软包餐椅' });
  await chairLine.locator('input').fill('5');
  await chairLine.getByRole('button', { name: '米白软包餐椅', exact: true }).click();
  await checkStockDetail('米白软包餐椅', '成品现货');
  await expect(dialog).toBeHidden();
  await closeDrawer();
  await expect(chairLine.locator('input')).toHaveValue('5');
  await dialog.getByRole('button', { name: '取消', exact: true }).click();
  await toolbar('新增组合套装').click();
  await expect(dialog).toContainText('新增组合套装');
  await dialog.getByRole('button', { name: '取消', exact: true }).click();
  await expect(dialog).not.toBeVisible();
  await switchTab('仓库中（2）');
  const shelfColumn = main.getByRole('columnheader', { name: '状态', exact: true });
  await expect(shelfColumn).toHaveCount(0);
  await expect(rowActions(6)).toHaveText(['上架', '编辑', '删除']);
  await checkBundleDialog(6, '上架', '上架后，该组合套装将移至「已上架」。', true);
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
  await expect(rowActions(9)).toHaveText(['放回仓库', '彻底删除']);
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
  console.log('已核对方案 01 的搜索结果、四个页签和共用表格布局。首套 10 个商品的换行为 ' + lines.join(' + ') + '。');
}
