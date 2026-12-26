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
export function createWorkspace(props:{product:Sku;section?:string},
  show:(section:Section)=>void) {
  const info = computed(()=>describe(props.product))
  const active = computed(()=>sections.find(item=>item.key===props.section)?.key ?? 'locations')
  const panels = reactive({locations:newPanel(),orders:newPanel(),history:newPanel()})
  const panel = computed(()=>panels[active.value])
  const panelWidth = ref(1100)
  const filters = computed(()=>[
    selectField('warehouse','仓库',props.product.warehouses),
    selectField('owner','货主',[...new Set(props.product.bins.map(b=>b.owner))]),
  ])
  const scope = computed(()=>panel.value.applied)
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
  function lookUp(position:Position,to:'orders'|'history') {
    apply({warehouse:position.warehouse,owner:position.owner},to)
    show(to)
  }
  function reset() {
    apply({})
  }
  return { active, info, panel, filters, scope, matches, apply, reset, show, lookUp, panelWidth }
}
export const workspaceKey:InjectionKey<ReturnType<typeof createWorkspace>> = Symbol('stock-details')
export const useWorkspace = ()=>inject(workspaceKey)!
