import { computed, inject, reactive, ref, watch, type InjectionKey } from 'vue'
import type { FilterValues, ListFilter } from '@/components/foundation'
import { describe, type Position } from './detail'
import type { Sku, Operation } from './stock'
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

function newPanel() {
  return { draft:{} as FilterValues, applied:{} as FilterValues, current:1, pageSize:5 }
}
export function createWorkspace(props:{product:Sku;section?:string},
  show:(section:Section)=>void, operateAt:(action:Exclude<Operation,'入库'>,position:Position)=>void) {
  const info = computed(()=>describe(props.product))
  const active = computed(()=>sections.find(item=>item.key===props.section)?.key ?? 'locations')
  const selectedLocation=ref<LocationScope>(locationScopes[0])
  // Preserve the selected page per category when switching tabs.
  const locations=reactive(Object.fromEntries(locationScopes.map(name=>[name,newPanel()])))
  const panels=reactive({orders:newPanel(),history:newPanel()})
  const panelFor=(section:Section)=>section==='locations' ? locations[selectedLocation.value] : panels[section]
  const panel=computed(()=>panelFor(active.value))
  const panelWidth = ref(1100)
  // Both the header controls and the two-column distribution need this much content width.
  const stacked = computed(()=>panelWidth.value<664)
  const scope = computed(()=>panel.value.applied)
  function apply(draft=panel.value.draft,to=active.value) {
    const state=panelFor(to)
    state.draft={...draft}
    state.applied={...draft}
    state.current=1
  }
  watch(()=>props.product.history.length,()=>{
    // Show confirmed operations even after filtering by date or movement type.
    apply({},'history')
    selectedLocation.value=locationScopes[0]
    for (const group of Object.values(locations)) group.current=1
  })
  function reset() {
    apply({})
  }
  return { active, info, panel, scope, apply, reset, show, operateAt, panelWidth, stacked, selectedLocation }
}
export const workspaceKey:InjectionKey<ReturnType<typeof createWorkspace>> = Symbol('stock-details')
export const useWorkspace = ()=>inject(workspaceKey)!
