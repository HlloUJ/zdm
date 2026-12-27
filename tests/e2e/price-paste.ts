import type { Locator } from '@playwright/test';

export async function pastePrice(cell: Locator, text: string) {
  return cell.evaluate((target, value) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData('text/plain', value);
    return !target.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData }));
  }, text);
}
