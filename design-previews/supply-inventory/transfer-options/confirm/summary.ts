import type { StorageName } from '../../list-transfer-multi/draft'

export const allocationList = { id:'01', label:'分配清单', width:864 }
export type Route = { name?:string; storage:StorageName; amount:number }
export type Group = { name?:string; storage:StorageName; total:number; receivers:Route[] }

// The review only has the per-route amounts from the design sample.
const home={site:'装点猫中心仓'}
const depot={site:'厦门周转仓'}
const shop={site:'泉州旗舰店'}
const huli={site:'厦门湖里店'}
const factory={site:'福建石材厂仓库',supplier:'福建石材厂'}
function outgoing(storage:StorageName, shipments:[StorageName,number][]):Group {
  const receivers=shipments.map(([storage,amount])=>({storage,amount}))
  return {storage,receivers,total:receivers.reduce((n,r)=>n+r.amount,0)}
}

export const groups=[
  outgoing(home,[[depot,1],[shop,1],[huli,1],[factory,1]]),
  outgoing(shop,[[huli,1],[home,1]]),
  outgoing(factory,[[shop,2],[home,2]]),
]
const totals=new Map<StorageName,number>()
for(const group of groups) {
  for(const {storage,amount} of group.receivers) totals.set(storage,(totals.get(storage)??0)+amount)
}
export const incoming=Array.from(totals,([storage,amount])=>({storage,amount}))
export const total=groups.reduce((n,g)=>n+g.total,0)
export const maximum=Math.max(...groups.map(g=>g.total))
export const matrix=groups.map(g=>({
  ...g, cells:incoming.map(dest=>g.receivers.find(r=>r.storage===dest.storage)?.amount)
}))
