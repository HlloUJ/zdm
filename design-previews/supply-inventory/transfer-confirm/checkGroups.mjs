import assert from 'node:assert/strict'

export const exampleGroups = [
  ['装点猫中心仓',5,[['厦门周转仓',3],['泉州旗舰店',1],['厦门湖里店',1]]],
  ['泉州旗舰店',2,[['装点猫中心仓',2]]],
  ['福建石材厂仓库',19,[['厦门周转仓',7],['装点猫中心仓',12]]],
]
export const transitGroups = [
  ['装点猫中心仓',3,[['厦门周转仓',2],['厦门湖里店',1]]],
  ['厦门周转仓',2,[['福建石材厂 · 水头成品库',2]]],
]
export const exchangeGroups = [
  ['装点猫中心仓',1,[['泉州旗舰店',1]]],
  ['泉州旗舰店',1,[['装点猫中心仓',1]]],
]

// The standalone table retains its merged source and quantity cells.
export async function checkGroups(dialog,expected) {
  const table=dialog.locator('.incoming-review')
  await table.waitFor()
  assert.equal(await dialog.locator('table').count(),1)
  assert.deepEqual(await table.locator('thead th').allInnerTexts(),['调出地点','调出数量','调入地点','调入数量'])
  assert.doesNotMatch(await table.innerText(),/库存变化|原库存|调入后|最终库存|购买状态|已购买|未购买|供货方|备注|张|套/)
  assert.equal(await table.locator('tbody button').count(),0)
  const groups=await table.locator('tbody').evaluateAll(bodies=>bodies.map(body=>({
    name:body.dataset.source, total:Number(body.querySelector('.source-amount').innerText),
    spans:[...body.querySelectorAll('[rowspan]')].map(cell=>cell.rowSpan),
    receivers:[...body.rows].map(row=>[row.dataset.receiver,Number(row.querySelector('.route-amount').innerText)]),
  })))
  for (const {name,spans,receivers} of groups) {
    assert.deepEqual(spans,[receivers.length,receivers.length],name)
  }
  await checkTotals(dialog,groups,expected)
}

// Check the same per-source breakdown and batch totals across the table and allocation list.
export async function checkTotals(dialog,groups,expected) {
  if (expected) assert.deepEqual(groups.map(g=>[g.name,g.total,g.receivers]),expected)
  const destinations=new Set()
  let total=0
  assert.ok(groups.length>0)
  assert.equal(new Set(groups.map(g=>g.name)).size,groups.length)
  for (const {name,total:out,receivers} of groups) {
    assert.equal(new Set(receivers.map(([site])=>site)).size,receivers.length,name)
    assert.equal(out,receivers.reduce((sum,[,n])=>sum+n,0),name)
    for (const [site,n] of receivers) {
      assert.ok(site && n>0 && Number.isInteger(n),name)
      destinations.add(site)
    }
    total+=out
  }
  assert.deepEqual((await dialog.locator('.sums b,.sums strong').allInnerTexts()).map(Number),[groups.length,destinations.size,total])
}
