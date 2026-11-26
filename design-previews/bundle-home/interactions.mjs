import { expect } from '@playwright/test';

export async function checkInteractions(page, address) {
  await page.goto(address + '?v=01');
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
