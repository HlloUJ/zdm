import { expect, test, type Locator, type Page } from '@playwright/test';

type SpecMode = 'single' | 'layered';

export function registerPublishedSpecEditTests(openEditor: (page: Page, mode: SpecMode) => Promise<Locator>) {
  for (const mode of ['single', 'layered'] as const) {
    test(`published ${mode} specification deletion keeps table and column widths stable`, async ({ page }) => {
      await page.setViewportSize({ width: 1694, height: 900 });
      const dialog = await openEditor(page, mode);
      await dialog.getByRole('button', { name: '取消', exact: true }).click();
      const table = page.locator('.spec-table-block .t-table');

      for (const deleted of [1, 2]) {
        const widths = await table.getByText('删除', { exact: true }).first().evaluate(async (button) => {
          const grid = button.closest('.t-table')!;
          const measure = () => [grid, ...grid.querySelectorAll('thead th')]
            .map((element) => Math.round(element.getBoundingClientRect().width));
          const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
          await nextFrame();
          await nextFrame();
          const before = measure();
          (button as HTMLElement).click();
          const after: number[][] = [];
          for (let frame = 0; frame < 5; frame++) {
            await nextFrame();
            after.push(measure());
          }
          return { before, after };
        });

        await expect(table.locator('tr.supplier-removed')).toHaveCount(deleted);
        expect(widths.after).toEqual(Array.from({ length: 5 }, () => widths.before));
      }
      await expect(page.getByText('暂无有效规格', { exact: true })).toBeVisible();
    });

    test(`published ${mode} specifications keep their identity during add, delete and batch fill`, async ({ page }) => {
      const dialog = await openEditor(page, mode);
      const table = page.locator('.spec-table-block');
      const drawer = page.locator('.t-drawer--open');
      const edit = page.getByRole('button', { name: '编辑规格', exact: true });
      const batch = page.getByRole('button', { name: '批量填写', exact: true });
      const explanationInput = '请输入说明';

      await expect(dialog.getByText(mode === 'single' ? '单层展示' : '分层展示', { exact: true })).toBeVisible();
      await expect(dialog.getByRole('radio')).toHaveCount(0);
      await expect(dialog.getByRole('textbox')).toHaveCount(0);
      await expect(dialog.getByText(mode === 'single' ? '标准款' : '白色', { exact: true })).toBeVisible();
      await dialog.getByRole('button', { name: '取消', exact: true }).click();
      await expect(table.getByText('原规格说明', { exact: true })).toHaveCount(2);
      await expect(table.getByPlaceholder(explanationInput, { exact: true })).toHaveCount(0);
      await expect(table.getByPlaceholder('请输入价格', { exact: true })).toHaveCount(0);
      await expect(table.locator('.quantity-editor input')).toHaveCount(0);
      await expect(batch).toBeDisabled();

      await edit.click();
      if (mode === 'single') {
        await dialog.getByRole('button', { name: '新增规格项', exact: true }).click();
        await dialog.getByPlaceholder('请输入商品规格', { exact: true }).fill('新规格');
      } else {
        const color = dialog.locator('.spec-group').filter({ hasText: '颜色' });
        await expect(dialog.locator('.spec-attr-tag')).toHaveCount(0);
        await expect(color.locator('.spec-group-title').locator('..')).toHaveAttribute('draggable', 'false');
        await color.getByRole('button', { name: '新增属性值', exact: true }).click();
        await color.getByPlaceholder('请输入颜色', { exact: true }).fill('蓝色');
      }
      await dialog.getByRole('button', { name: '确认保存', exact: true }).click();
      const removed = table.locator('tbody tr')
        .filter({ hasText: '原规格说明' })
        .filter({ hasText: mode === 'single' ? '加长款' : '小号' });
      await removed.getByText('删除', { exact: true }).click();
      await expect(removed).toHaveClass(/supplier-removed/);
      await expect(removed.locator('input')).toHaveCount(0);

      await batch.click();
      await expect(drawer.getByText('首次上架后仅填充新增规格', { exact: false })).toBeVisible();
      await drawer.getByPlaceholder(explanationInput, { exact: true }).fill('新规格说明');
      await drawer.getByPlaceholder('请输入价格', { exact: true }).fill('35');
      await drawer.getByPlaceholder('请输入数量', { exact: true }).fill('4');
      await drawer.getByRole('button', { name: '确认保存', exact: true }).click();
      await expect(table.getByText('原规格说明', { exact: true })).toHaveCount(2);

      const saved = page.waitForRequest((request) =>
        request.method() === 'PUT' && /products\/95\/edit$/.test(new URL(request.url()).pathname),
      );
      await page.locator('.form-submit-bar').getByRole('button', { name: '确认保存', exact: true }).click();
      const variants = (await saved).postDataJSON().variants;
      expect(variants.filter((row: { id?: number }) => row.id != null)).toEqual([
        expect.objectContaining({
          id: 951,
          variantLabel: '标准款',
          displayMode: mode,
          salesAttributes: {
            ...(mode === 'layered' ? { attribute_2: '白色', attribute_3: '大号' } : {}),
            attribute_4: '原规格说明',
          },
          costPrice: 10,
          stock: 2,
        }),
      ]);
      expect(variants.filter((row: { id?: number }) => row.id == null)).toEqual(
        Array.from({ length: mode === 'layered' ? 4 : 1 }, () => expect.objectContaining({
          salesAttributes: expect.objectContaining({ attribute_4: '新规格说明' }),
          costPrice: 35,
          stock: 4,
        })),
      );
    });
  }
}
