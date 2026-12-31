import { computed, inject, reactive, ref, watch, type InjectionKey } from 'vue'
import type { FilterValues, ListFilter } from '@/components/foundation'
import { describe, type Position } from './detail'
import { inventoryKey, type Sku, type Operation } from './stock'
import { locationScopes, type LocationScope } from './distribution'

export const sections = [
  {key:'locations',label:'库存分布'},
  {key:'orders',label:'锁定订单'},
  {key:'history',label:'库存变动记录'},
] as const
export type Section = typeof sections[number]['key']
export const selectField = (key:string,label:string,options:string[]):ListFilter => ({
  key,label,kind:'select',options:options.map(value=>({value,label:value})),
})

const pageSizeOptions=[10,20,50]
function newPanel() {
  return reactive({
    draft:{} as FilterValues, applied:{} as FilterValues, current:1,
    pageSize:pageSizeOptions[0], pageSizeOptions,
  })
}
export function createWorkspace(props:{product:Sku;section?:string},
  show:(section:Section)=>void, operateAt:(action:Operation,position:Position)=>void) {
  const info = computed(()=>describe(props.product))
  const {can} = inject(inventoryKey)!
  const visible = computed(()=>sections.filter(s=>s.key==='locations'||can(s.key)))
  const active = computed(()=>visible.value.find(item=>item.key===props.section)?.key ?? 'locations')
  const selectedLocation=ref<LocationScope>(locationScopes[0])
  // Only the two table tabs use filters and pagination.
  const orders=newPanel()
  const history=newPanel()
  const panel=computed(()=>active.value==='orders' ? orders : history)
  const panelWidth = ref(1100)
  // Stack the summary and location cards when the detail panel is narrow.
  const stacked = computed(()=>panelWidth.value<664)
  const scope = computed(()=>panel.value.applied)
  function apply(draft=panel.value.draft,state=panel.value) {
    state.draft={...draft}
    state.applied={...draft}
    state.current=1
  }
  watch(()=>props.product.revision,()=>{
    // Show confirmed operations even after filtering by date or movement type.
    apply({},history)
    selectedLocation.value=locationScopes[0]
  })
  function reset() {
    apply({})
  }
  return { visible, active, info, panel, scope, apply, reset, show, operateAt, panelWidth, stacked, selectedLocation }
}
export const workspaceKey:InjectionKey<ReturnType<typeof createWorkspace>> = Symbol('stock-details')
export const useWorkspace = ()=>inject(workspaceKey)!
