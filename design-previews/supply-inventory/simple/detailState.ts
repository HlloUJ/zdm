import { computed, inject, reactive, ref, type InjectionKey } from 'vue'
import type { FilterValues, ListFilter } from '@/components/foundation'
import { describe, type Position } from './detail'
import type { Sku } from './model'

export const sections = [
  {key:'locations',label:'库存分布'},
  {key:'orders',label:'锁定订单'},
  {key:'history',label:'库存变动记录'},
] as const
export type Section = typeof sections[number]['key']
export const selectField = (key:string,label:string,options:string[]):ListFilter => ({
  key,label,kind:'select',options:options.map(value=>({value,label:value})),
})

function newPanel() {
  return { draft:{} as FilterValues, applied:{} as FilterValues, current:1, pageSize:5 }
}
export function createWorkspace(props:{product:Sku;design:number;section?:string},
  navigate:(mode:number,section:Section)=>void) {
  const info = computed(()=>describe(props.product))
  const active = computed(()=>sections.find(item=>item.key===props.section)?.key ??
    (props.design===4 ? 'orders' : 'locations'))
  const panels = reactive({locations:newPanel(),orders:newPanel(),history:newPanel()})
  const panel = computed(()=>panels[active.value])
  const panelWidth = ref(1100)
  const sharedSite = ref('')
  const linked = computed(()=>props.design===3)
  const filters = computed(()=>[
    ...linked.value ? [] : [selectField('warehouse','仓库',props.product.warehouses)],
    selectField('owner','货主',[...new Set(props.product.bins.map(b=>b.owner))]),
  ])
  const scope = computed<FilterValues>(()=>({
    ...panel.value.applied,
    warehouse:linked.value ? sharedSite.value : panel.value.applied.warehouse,
  }))
  const matches = (where:{warehouse:string;owner:string;nextOwner?:string}) => {
    const { warehouse,owner } = scope.value
    return (!warehouse || warehouse===where.warehouse) &&
      (!owner || owner===where.owner || owner===where.nextOwner)
  }
  function apply(draft=panel.value.draft,to=active.value) {
    const state=panels[to]
    state.draft={...draft}
    state.applied={...draft}
    state.current=1
  }
  function changeSite(name:string) {
    sharedSite.value=name
    Object.values(panels).forEach(v=>v.current=1)
  }
  function switchDesign(mode:number) {
    if (mode===props.design) return
    // Carry the active warehouse into and out of the linked view.
    if (mode===3) {
      sharedSite.value=String(panel.value.applied.warehouse || '')
      Object.values(panels).forEach(v=>{
        if ((v.applied.warehouse || '')!==sharedSite.value) v.current=1
      })
    } else if (linked.value) {
      Object.values(panels).forEach(v=>{
        v.draft.warehouse=v.applied.warehouse=sharedSite.value || undefined
      })
    }
    navigate(mode,active.value)
  }
  function show(to:Section) { navigate(props.design,to) }
  function lookUp(position:Position,to:'orders'|'history') {
    if (linked.value && sharedSite.value!==position.warehouse) changeSite(position.warehouse)
    apply({warehouse:position.warehouse,owner:position.owner},to)
    show(to)
  }
  function byPerson(person:string) {
    apply({order:person},'orders')
    show('orders')
  }
  function reset() {
    apply({})
  }
  return { active, info, panel, filters, scope, matches, apply, reset, switchDesign, show, lookUp,
    byPerson, linked, sharedSite, changeSite, panelWidth }
}
export const workspaceKey:InjectionKey<ReturnType<typeof createWorkspace>> = Symbol('stock-details')
export const useWorkspace = ()=>inject(workspaceKey)!
