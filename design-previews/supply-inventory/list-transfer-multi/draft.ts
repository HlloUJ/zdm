import { computed, inject, reactive, ref, type InjectionKey } from 'vue'
import { describe, type Position } from '../simple/detail'
import { distribution } from '../simple/distribution'
import { count, own, type Sku } from '../simple/stock'
import { transferLimit, transferStock } from '../simple/transfer'
import { siteName, type Destination } from '../simple/receive'
import { ownSites } from '../receipt/locations'

export const plans = ['06','07','08','09','10'] as const
const params=new URLSearchParams(location.search)
export const plan = plans.find(id => id === params.get('plan')) ?? '07'
export const routes = plan === '09'
export const wizard = plan === '10'
export type Line = Position & { limit: number; goal: string }
export type Source = { name: string; address: string; total: number; limit: number; lines: Line[] }
export type Drop = { id: number; from: string; to?: Destination; manual?: {regionCode:string;street:string}; amounts: Record<string,string> }
export type Edit = { current?: Drop; from: string }
const sum = <T>(items: T[], value: (item:T)=>number) => items.reduce((n,item)=>n+value(item),0)
const number = (text?: string) => Math.min(Number(text)||0,Number.MAX_SAFE_INTEGER)
export const qty = (d: Drop, l: Line) => number(d.amounts[l.key])
export const sameAddress = (a: string, b: string) => !!a && a.replace(/\s/g,'') === b.replace(/\s/g,'')

export function useDraft(product:Sku, example:boolean) {
  const sites = reactive<Source[]>(distribution(describe(product).positions)[0].sites.map(site => {
    const lines = site.rows.map(row => ({ ...row, limit: Math.max(0,transferLimit(product,row)), goal:'' }))
    return { name:site.warehouse, address:site.first.address, total:site.total, limit:sum(lines,l=>l.limit), lines }
  }))
  const lines = sites.flatMap(s=>s.lines)
  const unit = product.unit
  const exampleMode = example ? params.get('sample') : ''
  const note = ref(!example ? '' : exampleMode==='merge' ? '分货源清点，合并送至厦门周转仓' : '按调入地点分车装运，已购买和未购买分别清点')
  const origin = ref(example ? sites.find(s=>s.lines[0].place==='供应商')?.name : '')
  const current = computed(()=>sites.find(s=>s.name===origin.value) ?? sites.find(s=>s.limit)!)
  const active = ref(0)
  const step = ref(example && wizard ? 1 : 0)
  const attempted = ref(false)
  const checking = ref(false)
  const editing = ref<Edit>()
  const removing = ref<Drop>()
  const switching = ref<{drop:Drop;from:string}>()
  const drops = reactive<Drop[]>([])
  let sequence = 0
  const selected = computed(()=>drops.find(d=>d.id===active.value) ?? drops[0])
  // Give custom addresses the same stable labels they will receive on confirmation.
  const destinations = computed(()=>{
    const preview={...product,sites:{...product.sites}}
    const result=new Map<number,string>()
    for (const d of drops) {
      if (!d.to) continue
      const label=siteName(preview,d.to)
      preview.sites[label]={...d.to}
      result.set(d.id,label)
    }
    return result
  })
  const name = (d:Drop) => destinations.value.get(d.id)??''
  const source = (d:Drop) => sites.find(s=>s.name===d.from)
  const same = (s:Source|Line, to:Destination) =>
    ('warehouse' in s ? s.warehouse : s.name) === siteName(product,to) ||
    (to.site === '其他' && sameAddress(s.address,to.address))
  const blocked = (d:Drop,l:Line) => !d.to || !l.limit || same(l,d.to)
  const capacity = (l:Line) => wizard ? number(l.goal) : l.limit
  const assigned = (l:Line) => sum(drops,d=>qty(d,l))
  const left = (l:Line) => capacity(l)-assigned(l)
  const allowance = (d:Drop,l:Line) => Math.max(0,left(l)+qty(d,l))
  const atSource = (s:Source) => sum(s.lines,assigned)
  const atTarget = (d:Drop) => sum(lines,l=>qty(d,l))
  const sourceOverflow = (s:Source) => s.lines.some(l=>left(l)<0)
  const targetOverflow = (d:Drop) => lines.some(l=>qty(d,l)>0 && left(l)<0)
  const goalLines = computed(()=>lines.filter(l=>number(l.goal)||assigned(l)))
  const planned = computed(()=>sum(lines,l=>number(l.goal)))
  const start = computed(()=>wizard && !step.value)
  const overflow = computed(()=>start.value ? lines.some(l=>number(l.goal)>l.limit) : lines.some(l=>left(l)<0))
  const total = computed(()=>sum(lines,assigned))
  const balance = computed(()=>planned.value-total.value)
  const paid = computed(()=>sum(lines.filter(l=>l.stockType===own),assigned))
  const out = computed(()=>sites.filter(s=>atSource(s)>0))
  const legs = computed(()=>drops.flatMap(d=>lines.filter(l=>qty(d,l)>0).map(l=>({d,l,n:qty(d,l)}))))
  const incoming = computed(()=>[...new Set(legs.value.map(({d})=>name(d)))].map(label=>{
    const rows = legs.value.filter(({d})=>name(d)===label)
    return { name:label, address:rows[0].d.to!.address, rows, amount:sum(rows,r=>r.n) }
  }))
  const before = (label:string) => count(product,b=>b.warehouse===label)
  const after = (label:string) => {
    const s=out.value.find(s=>s.name===label)
    return before(label)+(incoming.value.find(r=>r.name===label)?.amount??0)-(s ? atSource(s) : 0)
  }
  const plannedSites = computed(()=>sites.filter(s=>s.lines.some(l=>l.goal)))
  const conflict = (destination:Destination, from:string, current?:Drop) => {
    const hasMatch = drops.some(d=>d!==current && d.to && (!routes || d.from===from) &&
      (destination.site==='其他' || d.to.site==='其他' ? sameAddress(d.to.address,destination.address)
        : name(d)===siteName(product,destination)))
    if (hasMatch) return routes ? '这条调拨路线已添加' : '已添加该调入地点'
    const possible = sites.filter(s=>s.limit && (!routes || s.name===from) &&
      (!wizard || s.lines.some(l=>l.goal)))
    if (!possible.some(s=>!same(s,destination))) return '调入地点不能与调出地点相同'
    if (current && lines.some(l=>qty(current,l) && same(l,destination))) return '该地点已有调出数量，不能调回原处'
    return ''
  }

  function add(from='', to?:Destination) {
    const drop:Drop = {id:++sequence,from,to,amounts:{}}
    drops.push(drop)
    active.value = drop.id
    return drops[drops.length-1]
  }
  function destination(to:Destination,manual?:Drop['manual']) {
    if (!editing.value) return
    const {current,from} = editing.value
    if (conflict(to,from,current)) return
    const d = current??add(from)
    d.to=to
    d.manual=manual
    editing.value=undefined
    attempted.value=false
  }
  function openTarget(current?:Drop) {
    editing.value={current,from:current?.from??''}
  }
  function updateFrom(d:Drop, from:string) {
    if (d.from === from) return
    if (atTarget(d) && switching.value?.drop!==d) {
      switching.value={drop:d,from}
      return
    }
    switching.value=undefined
    d.from=from
    d.amounts={}
    if (d.to && conflict(d.to,from,d)) d.to=undefined
  }
  function remove(d:Drop) {
    if (atTarget(d) && removing.value!==d) {
      removing.value=d
      return
    }
    const i=drops.indexOf(d)
    if (i>=0) drops.splice(i,1)
    if (d.id===active.value) active.value=(drops[i]??drops[i-1])?.id??0
    removing.value=undefined
    if (routes && !drops.length) add()
  }

  // Examples are deep links only. The list action always opens an empty draft.
  if (example) {
    const warehouse:Destination = {place:'装点猫仓库',organisation:'',site:'厦门周转仓',address:ownSites.装点猫仓库.厦门周转仓}
    const store:Destination = {place:'装点猫门店',organisation:'',site:'厦门湖里店',address:ownSites.装点猫门店.厦门湖里店}
    const targets=exampleMode==='merge'?[warehouse]:[warehouse,store]
    const sources=sites.filter(s=>s.lines[0].place==='供应商' || (exampleMode!=='split' && s.lines[0].place==='装点猫仓库'))
    for (const [index,to] of targets.entries()) {
      const shared = routes ? undefined : add('',to)
      for (const s of sources) {
        const d=shared??add(s.name,to)
        for (const l of s.lines) {
          const split = l.stockType!==own ? [2,3] : l.place==='装点猫仓库' ? [2,1] : [2,0]
          const value = Math.min(split[index], l.limit-assigned(l))
          if (value>0) d.amounts[l.key]=String(value)
        }
      }
    }
    active.value=drops[0].id
    if (wizard) lines.forEach(l=>{ if(assigned(l)) l.goal=String(assigned(l)) })
  } else if(routes) add()

  const invalid = computed(()=>{
    if (overflow.value) return start.value ? '调出数量超过可售库存' : wizard ? '分配数量超过计划调出数量' : '累计调拨数量超过可售库存'
    if (start.value) return planned.value ? '' : '请填写调出数量'
    if (!drops.length) return '请添加调入地点'
    if (routes && drops.some(d=>!d.from)) return '请选择调出地点'
    if (drops.some(d=>!d.to)) return '请选择调入地点'
    if (drops.some(d=>!atTarget(d))) return routes ? '请填写每条路线的数量或移除空行' : '请为每个调入地点分配数量或移除空地点'
    if (legs.value.some(({d,l})=>blocked(d,l))) return '请检查调出和调入地点'
    if (wizard && balance.value!==0) return '还有 '+balance.value+' '+unit+' 未分配'
    return ''
  })
  function review() {
    attempted.value=true
    if (invalid.value) {
      const empty=drops.find(d=>!atTarget(d))
      if (empty) active.value=empty.id
      return false
    }
    attempted.value=false
    if (start.value) step.value=1
    else checking.value=true
    return true
  }
  function save() {
    if (!checking.value || invalid.value || !legs.value.length) return false
    const next:Sku={...product,bins:product.bins.map(bin=>({...bin})),sites:{...product.sites},
      warehouses:[...product.warehouses],history:[...product.history]}
    for(const {d,l,n} of legs.value) {
      if (!d.to || !transferStock(next,l,d.to,n,note.value)) return false
    }
    Object.assign(product,next)
    checking.value=false
    return true
  }
  return reactive({ product,sites,lines,unit,note,origin,current,active,step,start,attempted,checking,editing,removing,switching,
    drops,selected,name,source,blocked,capacity,assigned,left,allowance,atSource,atTarget,sourceOverflow,targetOverflow,
    goalLines,planned,plannedSites,overflow,total,balance,paid,out,legs,incoming,before,after,conflict,
    add,destination,openTarget,updateFrom,remove,invalid,review,save })
}

export const draftKey:InjectionKey<ReturnType<typeof useDraft>>=Symbol('multi-transfer')
export const useAllocation=()=>inject(draftKey)!
