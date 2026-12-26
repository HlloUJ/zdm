import { chromium } from 'playwright';
export const viewport = { width: 1680, height: 980 };
export async function offlinePage(scale=2) {
  const browser = await chromium.launch({ headless:true, args:['--disable-gpu'] });
  const page = await browser.newPage({ viewport,deviceScaleFactor:scale,locale:'zh-CN',reducedMotion:'reduce',offline:true });
  page.setDefaultTimeout(5500);
  return {browser,page};
}
export async function settle(page) {
  if (await page.locator('.pricing-detail').count()) {
    await page.locator('.pricing-detail[data-displayed=true]').waitFor();
  }
  await page.mouse.move(2,2);
  await page.evaluate(async ()=>{
    const paint = () => new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
    await document.fonts.ready;
    await Promise.all([...document.images].map(i=>i.decode()));
    await paint();
    await Promise.allSettled(document.getAnimations().filter(a=>a.effect.getTiming().iterations!==Infinity).map(a=>a.finished));
    await paint();
  });
}
