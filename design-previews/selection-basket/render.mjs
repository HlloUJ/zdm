import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
const browser = await chromium.launch()
const out = new URL('./review/', import.meta.url)
const variants = ['01','02','03','04','05']
try {
  const page = await browser.newPage({ viewport:{width:1745,height:860},deviceScaleFactor:1 })
  page.setDefaultTimeout(5000)
  const errors = []
  page.on('pageerror', err=>errors.push(String(err)))
  page.on('request', req=>{ if (/^https?:/.test(req.url())) errors.push(req.url()) })
  await page.goto(new URL('preview.html',out).href)
  console.log(browser.version())
  async function checkThumbnailSize(v) {
    if (v !== '01') return
    const sizes = await page.locator('.entry .photo').evaluateAll(photos => photos.map(photo => {
      const {width,height} = photo.getBoundingClientRect()
      return [width,height]
    }))
    assert.ok(sizes.length && sizes.every(([width,height]) => width === 64 && height === 64))
  }
  async function open(v) {
    await page.evaluate(v=>{location.hash=v},v)
    await page.waitForSelector('[data-v="'+v+'"] .entry')
    await page.evaluate(async()=>{await document.fonts.ready; await Promise.all(Array.from(document.images,i=>i.decode()))})
    assert.equal(await page.locator('.entry').count(),3)
    assert.equal(await page.locator('.receipt strong').textContent(),'10 件')
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
    assert.equal(await page.locator('.remove').count(),3)
    await checkThumbnailSize(v)
  }
  for (const v of (process.argv[2] ? [process.argv[2]] : variants)) {
    assert.ok(variants.includes(v))
    await open(v)
    const shot=await page.screenshot({animations:'disabled',path:fileURLToPath(new URL(v+'.png',out))})
    console.log(v,shot.length,await page.evaluate(()=>['.pager','.receipt','.entry'].map(s=>Math.ceil(document.querySelector(s).getBoundingClientRect().bottom))))
  }
  for (const width of [1745,1440,1280]) {
    await page.setViewportSize({width,height:860})
    for (const v of variants) {
      await open(v)
      assert.ok(await page.evaluate(()=>[...document.querySelectorAll('.pager,.receipt')].every(el=>el.getBoundingClientRect().bottom<=860)))
      await page.locator('.switch label').last().click()
      assert.equal(await page.locator('.entry').count(),7)
      await checkThumbnailSize(v)
      await page.locator('.remove :is(a,button)').first().click()
      assert.equal(await page.locator('.entry').count(),6)
      assert.equal(await page.locator('.receipt strong').textContent(),'9 件')
      await page.locator('.switch label').first().click()
      assert.equal(await page.locator('.entry').count(),3)
    }
    console.log(width,'OK')
  }
  await page.goto(new URL('index.html',out).href)
  for (const v of variants) {
    await page.locator('a[href="#'+v+'"]').click()
    await page.waitForSelector('nav a[aria-current="page"][href="#'+v+'"]')
    await page.evaluate(()=>document.querySelector('img').decode())
    assert.equal(await page.locator('#full').getAttribute('href'),v+'.png')
    assert.equal(await page.locator('#live').getAttribute('href'),'preview.html#'+v)
    assert.deepEqual(await page.locator('img').evaluate(el=>[el.naturalWidth,el.naturalHeight]),[1745,860])
  }
  await page.keyboard.press('ArrowRight')
  await page.waitForSelector('nav a[aria-current="page"][href="#01"]')
  await page.keyboard.press('ArrowLeft')
  await page.waitForSelector('nav a[aria-current="page"][href="#05"]')
  assert.deepEqual(errors,[])
  console.log('Gallery OK')
} finally { await browser.close() }
