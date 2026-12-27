import { fileURLToPath } from 'node:url';
import { openPreview, ids, openPlate, inspect, viewport } from './preview-tools.mjs';
const output = name => fileURLToPath(new URL('./review/' + name + '.png', import.meta.url));
const plans = [1,2,3,4,5];
await openPreview(async (page, version) => {
  console.log('Chromium', version, viewport);
  for (const kind of ids) {
    for (const plan of plans) {
      await openPlate(page, kind, plan);
      const name = '0' + plan + '-' + kind;
      console.log(name, JSON.stringify(await inspect(page)));
      await page.screenshot({ path: output(name), animations:'disabled' });
    }
  }
},'?raw&plan=1');
