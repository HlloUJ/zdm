import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
const browser = await chromium.launch()
const out = new URL('./review/', import.meta.url)
try {
  const page = await browser.newPage({ viewport: {width:1425, height:860}, deviceScaleFactor:1 })
  const errors = []
  page.on('pageerror', err=>errors.push(String(err)))
  page.on('request', req=>{ if (/^https?:/.test(req.url())) errors.push(req.url()) })
  await page.goto(new URL('preview.html',out).href)
  await page.waitForSelector('.sample',{timeout:5000})
  await page.evaluate(async()=>{await document.fonts.ready; await Promise.all(Array.from(document.images,i=>i.decode()))})
  console.log(browser.version())
  for (const width of [1425,1366,1280,1440,1680]) {
    await page.setViewportSize({width,height:860})
    for (const v of ['01','02','03','04','05']) {
      await page.evaluate(v=>{location.hash=v},v)
      await page.waitForSelector('[data-layout="'+v+'"]')
      const stats=await page.evaluate(()=>{
        const nodes=[...document.querySelectorAll('.sample')]
        const pos=n=>n.getBoundingClientRect()
        const rect=nodes.map(pos)
        const defects=[]
        for (const [i,node] of nodes.entries()) {
          const parts=[...node.querySelectorAll('.product-name,.price,.t-button,.t-tag')]
          for (const [j,n] of parts.entries()) {
            const b=pos(n)
            if (b.left<rect[i].left-1 || b.right>rect[i].right+1 || n.scrollWidth>n.clientWidth+1)
              defects.push([i,n.className,'out'])
            if (n.matches('.price') && b.height>33) defects.push([i,'price wrap'])
            for (const o of parts.slice(j+1)) {
              const c=pos(o)
              if (Math.min(b.right,c.right)>Math.max(b.left,c.left)+1 && Math.min(b.bottom,c.bottom)>Math.max(b.top,c.top)+1)
                defects.push([i,n.className,o.className])
            }
          }
        }
        return {count: nodes.length, columns:rect.filter(r=>r.y===rect[0].y).length, y:rect[0].y, row2:rect[11].bottom, disabled:nodes.filter(n=>n.querySelector('button:disabled')).length, defects}
      })
      if (width===1425 || stats.defects.length) console.log(width,v,JSON.stringify(stats))
      assert.deepEqual([stats.count,stats.columns,stats.disabled],[18,6,10])
      if (stats.defects.length) errors.push([width,v,stats.defects.length])
      if (width===1425) await page.screenshot({path:fileURLToPath(new URL(v+'.png',out))})
    }
  }
  assert.deepEqual(errors,[])
} finally {await browser.close()}
