import { computed, inject, reactive, ref, watch, type InjectionKey } from 'vue'
import type { FilterValues, ListFilter } from '@/components/foundation'
import { describe, type Position } from './detail'
import { external, stockTypes, type Sku, type Bin, type Change } from './stock'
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
  show:(section:Section)=>void) {
  const info = computed(()=>describe(props.product))
  const active = computed(()=>sections.find(item=>item.key===props.section)?.key ?? 'locations')
  const selectedLocation=ref<LocationScope>(locationScopes[0])
  // Remember each category's page when navigating to a linked order or movement.
  const locations=reactive(Object.fromEntries(locationScopes.map(name=>[name,newPanel()])))
  const panels=reactive({orders:newPanel(),history:newPanel()})
  const panelFor=(section:Section)=>section==='locations' ? locations[selectedLocation.value] : panels[section]
  const panel=computed(()=>panelFor(active.value))
  const panelWidth = ref(1100)
  const filters = computed(()=>[
    selectField('warehouse','存放位置',props.product.warehouses),
    selectField('stockType','库存类型',[...stockTypes]),
    ...(panel.value.draft.stockType===external ? [selectField('provider','供货方',props.product.providers)] : []),
  ])
  const scope = computed(()=>panel.value.applied)
  function matches(where:Pick<Bin,'warehouse'|'stockType'|'provider'>|Change) {
    const { warehouse,stockType,provider } = scope.value
    if (warehouse && warehouse!==where.warehouse) return false
    const sides='changes' in where ? where.changes : [where]
    return sides.some(side=>(!stockType || stockType===side.stockType) &&
      (stockType!==external || !provider || provider===side.provider))
  }
  watch(()=>panel.value.draft.stockType, value=>{
    if (value!==external) delete panel.value.draft.provider
  })
  function apply(draft=panel.value.draft,to=active.value) {
    const state=panelFor(to)
    state.draft={...draft}
    state.applied={...draft}
    state.current=1
  }
  function lookUp(position:Position|Pick<Position,'warehouse'>,to:'orders'|'history') {
    const {warehouse}=position
    apply('stockType' in position ? {warehouse,stockType:position.stockType,provider:position.provider} : {warehouse},to)
    show(to)
  }
  watch(()=>props.product.history.length,()=>{
    // A confirmed operation should be visible even after a previous day or site filter.
    apply({},'history')
    selectedLocation.value=locationScopes[0]
    for (const group of Object.values(locations)) group.current=1
  })
  function reset() {
    apply({})
  }
  return { active, info, panel, filters, scope, matches, apply, reset, show, lookUp, panelWidth, selectedLocation }
}
export const workspaceKey:InjectionKey<ReturnType<typeof createWorkspace>> = Symbol('stock-details')
export const useWorkspace = ()=>inject(workspaceKey)!
