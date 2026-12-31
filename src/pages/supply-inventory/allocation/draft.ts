import { computed, inject, reactive, ref, type InjectionKey } from 'vue'
import { describe, type Balance, type Position } from '../detail'
import { distribution } from '../distribution'
import { own, type Sku } from '../stock'
import { transferLimit } from '../transfer'
import { type Destination } from '../receive'
import type { InventoryLine } from '@/services/supplyInventory'
import { positiveQuantity } from '../positiveQuantity'

export type Line = Position & { limit: number }
export type Source = Balance & {
  name: string; address: string; storage: StorageName; ref: string
  limit: number; lines: Line[]; note: string
}
export type Drop = {
  id: number; from: string; to: Destination
  amounts: Record<string,string>; increasedAt: Record<string,number>
}
const sum = <T>(items: T[], value: (item:T)=>number) => items.reduce((n,item)=>n+value(item),0)
const number = (text?: string) => Math.min(Number(text)||0,Number.MAX_SAFE_INTEGER)
export const qty = (d: Drop, l: Line) => number(d.amounts[l.key])
export type StorageName = { site:string; supplier?:string; tenant?:string }
export type Group = {
  name:string; storage:StorageName; total:number
  receivers:{name:string;ref:string;storage:StorageName;amount:number}[]
}

export function useDraft(product:Sku) {
  function storageNames(location:Destination):StorageName {
    const org=product.directory.lookup(location.organisation)
    if (!org) return {site:location.site}
    return org.kind==='租户' ? {site:location.site,tenant:org.name} : {site:location.site,supplier:org.name}
  }
  const sites = reactive<Source[]>(distribution(describe(product).positions)[0].sites.map(site => {
    const lines = site.rows.map(row => ({
      ...row, limit:Math.max(0,Math.min(row.available,transferLimit(product,row))),
    }))
    return {
      name:site.warehouse, address:site.first.address, storage:storageNames(site.first),
      total:site.total, locked:site.locked, available:site.available,
      ref:site.first.ref,
      limit:sum(lines,l=>l.limit), lines, note:'',
    }
  }))
  const lines = sites.flatMap(s=>s.lines)
  const unit = product.unit
  const origin = ref('')
  const current = computed(()=>sites.find(s=>s.name===origin.value) ?? sites.find(s=>s.limit)!)
  const attempted = ref(false)
  const checking = ref(false)
  const addingFrom = ref<string>()
  const drops = reactive<Drop[]>([])
  let sequence = 0
  const shown = computed(()=>drops.filter(d=>d.from===current.value.name).reverse())
  const excluded = computed(()=>new Set([current.value.ref,...shown.value.map(d=>d.to.ref)]))
  const targetStorage = (d:Drop) => storageNames(d.to)
  const targetLabel = (d:Drop) => {
    const {supplier,tenant,site}=targetStorage(d)
    return [site,supplier || tenant].filter(Boolean).join(' · ')
  }
  const source = (d:Drop) => sites.find(s=>s.name===d.from)!
  const blocked = (d:Drop,l:Line) => !l.limit || l.warehouse!==d.from || l.ref===d.to.ref
  // All destinations share the original sellable quantity of one stock line.
  // A reduction, focus change or reordering must not move the error to another field.
  let edit = 0
  function setAmount(d:Drop,l:Line,text:string) {
    if (text && !positiveQuantity.test(text)) return
    if (number(text)>qty(d,l)) d.increasedAt[l.key]=++edit
    d.amounts[l.key]=text
    if (attempted.value && !invalid.value) attempted.value=false
  }
  const allocations = computed(()=>new Map(lines.map(l=>{
    let amount=0
    let latest:Drop|undefined
    for (const d of drops) {
      if (d.from!==l.warehouse) continue
      const value=qty(d,l)
      if (!value) continue
      amount+=value
      if (!latest || (d.increasedAt[l.key]??0)>=(latest.increasedAt[l.key]??0)) latest=d
    }
    return [l.key,{amount,errorAt:amount>l.limit ? latest?.id : undefined}] as const
  })))
  const assigned = (l:Line) => allocations.value.get(l.key)!.amount
  const left = (l:Line) => l.limit-assigned(l)
  const causesOverflow = (d:Drop,l:Line) => allocations.value.get(l.key)?.errorAt===d.id
  const atSource = (s:Source) => sum(s.lines,assigned)
  const atTarget = (d:Drop) => sum(source(d).lines,l=>qty(d,l))
  const sourceOverflow = (s:Source) => s.lines.some(l=>left(l)<0)
  const overflow = computed(()=>sites.some(sourceOverflow))
  const total = computed(()=>sum(lines,assigned))
  const paid = computed(()=>sum(lines.filter(l=>l.stockType===own),assigned))
  const out = computed(()=>sites.filter(s=>atSource(s)>0))
  const legs = computed(()=>drops.flatMap(d=>source(d).lines.filter(l=>qty(d,l)>0).map(l=>({d,l,n:qty(d,l)}))))
  const incoming = computed(()=>new Set(legs.value.map(({d})=>d.to.ref)).size)
  const groups = computed<Group[]>(()=>out.value.map(s=>({
    name:s.name,storage:s.storage,total:atSource(s),
    receivers:drops.filter(d=>d.from===s.name && atTarget(d)>0).map(d=>({
      name:d.to.site,ref:d.to.ref,storage:targetStorage(d),amount:atTarget(d),
    })),
  })))
  // Use the same live issues for source labels, the button and final validation.
  const missing = computed(()=>drops.filter(d=>!atTarget(d)))
  const blockedRoute = computed(()=>legs.value.find(({d,l})=>blocked(d,l))?.d)
  function issueAt(from:string) {
    if (!attempted.value) return ''
    if (missing.value.some(d=>d.from===from)) return '待填数量'
    return blockedRoute.value?.from===from ? '地点异常' : ''
  }
  const invalid = computed(()=>{
    if (overflow.value) return '累计调拨数量超过可售库存'
    if (!drops.length) return '请添加调入地点'
    if (missing.value.length) return '请填写调拨数量或移除空白调入地点'
    if (blockedRoute.value) return '请检查调出地点和调入地点'
    return ''
  })
  function destination(destinations:Destination[]) {
    const from=addingFrom.value
    if (!from || from!==current.value.name) return
    if (!missing.value.length) attempted.value=false
    let latest:number|undefined
    for (const to of destinations) {
      if (excluded.value.has(to.ref) || !product.directory.byRef.has(to.ref)) continue
      latest=++sequence
      drops.push({id:latest,from,to,amounts:{},increasedAt:{}})
    }
    addingFrom.value=undefined
    return latest
  }
  function openTarget() {
    if (current.value.limit) addingFrom.value=current.value.name
  }
  function remove(d:Drop) {
    const i=drops.indexOf(d)
    if (i>=0) drops.splice(i,1)
    if (!missing.value.length) attempted.value=false
  }
  function review() {
    attempted.value=true
    if (invalid.value) {
      const problem=sites.find(sourceOverflow)?.name ?? missing.value[0]?.from ?? blockedRoute.value?.from
      if (problem) origin.value=problem
      return false
    }
    attempted.value=false
    checking.value=true
    return true
  }
  function transferLines(): InventoryLine[] {
    if (!checking.value || invalid.value) return []
    return legs.value.map(({d,l,n})=>({
      balanceId:product.bins[Number(l.key)].id,siteRef:d.to.ref,quantity:n,note:source(d).note.trim(),
    }))
  }
  return reactive({product,sites,unit,origin,current,attempted,checking,addingFrom,issueAt,
    drops,shown,excluded,targetStorage,targetLabel,blocked,setAmount,assigned,causesOverflow,atSource,atTarget,
    sourceOverflow,overflow,total,paid,out,incoming,groups,destination,openTarget,remove,invalid,review,transferLines})
}

export const draftKey:InjectionKey<ReturnType<typeof useDraft>>=Symbol('multi-transfer')
export const useAllocation=()=>inject(draftKey)!
