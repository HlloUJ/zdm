import { computed, inject, reactive, ref, type InjectionKey } from 'vue'
import { describe, type Balance, type Position } from '../simple/detail'
import { distribution } from '../simple/distribution'
import { count, own, type Sku, type StorageSite } from '../simple/stock'
import { transferLimit, transferStock } from '../simple/transfer'
import { siteName, type Destination } from '../simple/receive'
import { lookup, organisations, ownSites, providerKey } from '../receipt/locations'

const params=new URLSearchParams(location.search)
export const plan = '08'
export type Line = Position & { limit: number }
export type Source = Balance & {
  name: string; address: string; storage: StorageName; paidAvailable: number
  limit: number; lines: Line[]; note: string
}
export type Drop = {
  id: number; from: string; to: Destination
  amounts: Record<string,string>; increasedAt: Record<string,number>
}
const sum = <T>(items: T[], value: (item:T)=>number) => items.reduce((n,item)=>n+value(item),0)
const number = (text?: string) => Math.min(Number(text)||0,Number.MAX_SAFE_INTEGER)
export const qty = (d: Drop, l: Line) => number(d.amounts[l.key])
export const sameAddress = (a: string, b: string) => !!a && a.replace(/\s/g,'') === b.replace(/\s/g,'')

// Display the custodian and the full storage site without changing the warehouse
// key used for balances, duplicate checks and numbered custom addresses.
export type StorageName = { site:string; supplier?:string; tenant?:string }
function storageNames(location:StorageSite, warehouse:string):StorageName {
  if (location.place!=='供应商') return {site:warehouse}
  const site=location.site || warehouse
  // Opening stock has no organisation key. Match its registered site and address.
  const custodian=location.organisation
    ? lookup(location.organisation)
    : organisations.find(org=>org.sites[site] && org.sites[site]===location.address)
  if (!custodian) return {site:warehouse}
  const prefix=custodian.name+' · '
  const displaySite=site==='其他' && warehouse.startsWith(prefix) ? warehouse.slice(prefix.length) : site
  return custodian.kind==='租户'
    ? {site:displaySite,tenant:custodian.name}
    : {site:displaySite,supplier:custodian.name}
}

export function useDraft(product:Sku, example:boolean) {
  const sample=example ? params.get('sample') : ''
  if ((sample!=='confirm-origin' && sample!=='entry-origin') || product.id!=='C100826') return buildDraft(product,example,sample)

  // This preview starts after the 11-unit example. The transit warehouse
  // sends two of its six stored units and also receives two in the same batch.
  const first=buildDraft(product,true,'confirm')
  const outgoing=first.drops.filter(d=>d.from==='装点猫中心仓')
  const factory=first.drops.find(d=>d.to.site==='水头成品库')
  if (!factory || !first.save()) return first
  const next=buildDraft(product,false,'')
  for (const d of outgoing) {
    next.origin=d.from
    next.openTarget()
    next.destination(d.to)
    Object.assign(next.shown[0].amounts,d.amounts)
  }
  next.origin='厦门周转仓'
  next.openTarget()
  next.destination(factory.to)
  for (const line of next.current.lines) next.shown[0].amounts[line.key]='1'
  if (sample==='confirm-origin') next.review()
  return next
}

function buildDraft(product:Sku, example:boolean, exampleMode:string|null) {
  const sites = reactive<Source[]>(distribution(describe(product).positions)[0].sites.map(site => {
    const lines = site.rows.map(row => ({
      ...row, limit:Math.max(0,Math.min(row.available,transferLimit(product,row))),
    }))
    return {
      name:site.warehouse, address:site.first.address, storage:storageNames(site.first,site.warehouse),
      total:site.total, locked:site.locked, available:site.available,
      paidAvailable:sum(lines,l=>l.stockType===own ? l.available : 0),
      limit:sum(lines,l=>l.limit), lines, note:'',
    }
  }))
  const lines = sites.flatMap(s=>s.lines)
  const unit = product.unit
  const origin = ref(example ? sites.find(s=>s.limit && s.lines[0].place==='供应商')?.name : '')
  const current = computed(()=>sites.find(s=>s.name===origin.value) ?? sites.find(s=>s.limit)!)
  const attempted = ref(false)
  const checking = ref(false)
  const addingFrom = ref<string>()
  const drops = reactive<Drop[]>([])
  let sequence = 0
  // Reverse only the current source's view. Confirmation and custom address labels use insertion order.
  const shown = computed(()=>drops.filter(d=>d.from===current.value.name).reverse())
  // Give custom addresses the same stable labels they will receive on confirmation.
  const destinations = computed(()=>{
    const preview={...product,sites:{...product.sites}}
    const result=new Map<number,string>()
    for (const d of drops) {
      const label=siteName(preview,d.to)
      preview.sites[label]={...d.to}
      result.set(d.id,label)
    }
    return result
  })
  const name = (d:Drop) => destinations.value.get(d.id)??''
  const targetStorage = (d:Drop) => storageNames(d.to,name(d))
  const targetLabel = (d:Drop) => {
    const { supplier,site }=targetStorage(d)
    return supplier ? '供应商 '+supplier+'，货物存放地 '+site : name(d)
  }
  const source = (d:Drop) => sites.find(s=>s.name===d.from)!
  const same = (s:Source|Line,to:Destination) =>
    ('warehouse' in s ? s.warehouse : s.name) === siteName(product,to) ||
    (to.site==='其他' && sameAddress(s.address,to.address))
  const blocked = (d:Drop,l:Line) => !l.limit || l.warehouse!==d.from || same(l,d.to)
  // All destinations share the original sellable quantity of one stock line.
  // A reduction, focus change or reordering must not move the error to another field.
  let edit = 0
  function setAmount(d:Drop,l:Line,text:string) {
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
  const incoming = computed(()=>[...new Set(legs.value.map(({d})=>name(d)))].map(label=>{
    const rows = legs.value.filter(({d})=>name(d)===label)
    return { name:label, address:rows[0].d.to.address, storage:targetStorage(rows[0].d), rows, amount:sum(rows,r=>r.n) }
  }))
  const before = (label:string) => count(product,b=>b.warehouse===label)
  const after = (label:string) => {
    const s=out.value.find(s=>s.name===label)
    return before(label)+(incoming.value.find(r=>r.name===label)?.amount??0)-(s ? atSource(s) : 0)
  }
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
    if (blockedRoute.value) return '请检查调出位置和调入地点'
    return ''
  })
  function conflict(to:Destination,from:string) {
    const site=sites.find(s=>s.name===from)
    if (!site?.limit) return '该位置没有可售库存'
    if (same(site,to)) return '调入地点不能与调出位置相同'
    const duplicate=drops.some(d=>d.from===from &&
      (to.site==='其他'||d.to.site==='其他' ? sameAddress(d.to.address,to.address) : name(d)===siteName(product,to)))
    return duplicate ? '此调出位置已添加该调入地点' : ''
  }

  function add(from:string,to:Destination) {
    drops.push({ id:++sequence,from,to,amounts:{},increasedAt:{} })
    return drops[drops.length-1]
  }
  function destination(to:Destination) {
    const from=addingFrom.value
    if (!from || conflict(to,from)) return
    // Adding a destination must not dismiss errors on another source.
    if (!missing.value.length) attempted.value=false
    const d=add(from,to)
    addingFrom.value=undefined
    return d.id
  }
  function openTarget() {
    if (current.value.limit) addingFrom.value=current.value.name
  }
  function remove(d:Drop) {
    const i=drops.indexOf(d)
    if (i>=0) drops.splice(i,1)
    if (!missing.value.length) attempted.value=false
  }
  // Examples are deep links only. The list action always opens an empty draft.
  if (exampleMode==='overflow' && product.id==='C100826') {
    const center=sites.find(site=>site.name==='装点猫中心仓')!
    origin.value=center.name
    for (const [site,value] of [['泉州旗舰店','4'],['厦门湖里店','3']] as const) {
      const d=add(center.name,{place:'装点猫门店',organisation:'',site,address:ownSites.装点猫门店[site]})
      setAmount(d,center.lines[0],value)
    }
  } else if (example) {
    const warehouse:Destination = {place:'装点猫仓库',organisation:'',site:'厦门周转仓',address:ownSites.装点猫仓库.厦门周转仓}
    const store:Destination = {place:'装点猫门店',organisation:'',site:'厦门湖里店',address:ownSites.装点猫门店.厦门湖里店}
    const targets=exampleMode==='merge'?[warehouse]:[warehouse,store]
    const sources=sites.filter(s=>s.lines[0].place==='供应商' || (exampleMode!=='split' && s.lines[0].place==='装点猫仓库'))
    for (const s of sources) {
      if (s.paidAvailable && s.paidAvailable<s.available) s.note='已购买和未购买的货品分开清点'
      else if (s.lines[0].place==='供应商') s.note='按调入地点分箱，随货附上明细'
      else s.note=exampleMode==='merge' ? '随车附上出仓清单' : '按调入地点分车装运'
    }
    for (const [index,to] of targets.entries()) {
      for (const s of sources) {
        const d=add(s.name,to)
        for (const l of s.lines) {
          const split = l.stockType!==own ? [2,3] : l.place==='装点猫仓库' ? [2,1] : [2,0]
          const value = Math.min(split[index], l.limit-assigned(l))
          if (value>0) d.amounts[l.key]=String(value)
        }
        if (!atTarget(d)) drops.pop()
      }
    }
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
  function save() {
    if (!checking.value || invalid.value || !legs.value.length) return false
    const next:Sku={...product,bins:product.bins.map(bin=>({...bin})),sites:{...product.sites},
      warehouses:[...product.warehouses],history:[...product.history]}
    for(const {d,l,n} of legs.value) {
      if (!transferStock(next,l,d.to,n,source(d).note)) return false
    }
    Object.assign(product,next)
    checking.value=false
    return true
  }
  // The confirmation bookmark reproduces the three-destination review example.
  if (exampleMode==='confirm' || exampleMode==='confirm-scroll') {
    const org=lookup(providerKey('供应商','福建石材厂'))
    const site='水头成品库'
    const line=lines.find(l=>l.warehouse==='福建石材厂仓库' && l.stockType===own && left(l)>0)
    if (org?.sites[site] && line) {
      const d=add(line.warehouse,{place:'供应商',organisation:org.key,site,address:org.sites[site]})
      d.amounts[line.key]='1'
      // The long confirmation uses the existing partner stores and available stock.
      if (exampleMode==='confirm-scroll') {
        const stores=organisations.filter(o=>o.tenantType==='城市合伙人门店').flatMap(o=>
          Object.entries(o.sites).map(([site,address])=>({place:'供应商' as const,organisation:o.key,site,address})))
        for (const source of sites) {
          const balance=source.lines.find(l=>l.stockType!==own && left(l)>0) ?? source.lines.find(l=>left(l)>0)
          if (!balance) continue
          for (const to of stores.slice(0,left(balance))) add(source.name,to).amounts[balance.key]='1'
        }
      }
      review()
    }
  }
  return reactive({ product,sites,unit,origin,current,attempted,checking,addingFrom,issueAt,
    drops,shown,name,targetStorage,targetLabel,blocked,setAmount,assigned,causesOverflow,atSource,atTarget,sourceOverflow,
    overflow,total,paid,out,incoming,before,after,conflict,destination,openTarget,remove,invalid,review,save })
}

export const draftKey:InjectionKey<ReturnType<typeof useDraft>>=Symbol('multi-transfer')
export const useAllocation=()=>inject(draftKey)!
