import { expect, type Locator, type Page } from '@playwright/test';

export async function expectCenteredLoading(control: Locator, before: Awaited<ReturnType<Locator['boundingBox']>>) {
  expect(before).not.toBeNull();
  const spinner = control.locator('.t-loading__gradient');
  await expect(spinner).toBeVisible();
  expect(await control.boundingBox()).toEqual(before);
  const icon = await spinner.boundingBox();
  expect(icon).not.toBeNull();
  // The SVG rotates, so compare its center rather than its bounding rectangle.
  expect(Math.abs(icon!.x + icon!.width / 2 - before!.x - before!.width / 2)).toBeLessThan(1);
  expect(Math.abs(icon!.y + icon!.height / 2 - before!.y - before!.height / 2)).toBeLessThan(1);
  if (await control.evaluate(node => node.classList.contains('t-link'))) {
    await expect(control).toHaveCSS('-webkit-text-fill-color', 'rgba(0, 0, 0, 0)');
  } else {
    await expect(control.locator('.t-button__text')).toHaveCSS('opacity', '0');
  }
}

export async function checkLoadingOnClick(page: Page, control: Locator, url: string) {
  await control.scrollIntoViewIfNeeded();
  const before = await control.boundingBox();
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  await page.route(url, async route => {
    await pending;
    await route.fallback();
  }, { times: 1 });
  try {
    await control.click();
    await expectCenteredLoading(control, before);
    const prefix = control.locator('.t-link__prefix-icon > .t-icon');
    if (await prefix.count()) await expect(prefix).toHaveCSS('opacity', '0');
  } finally {
    release();
  }
  return before;
}
