<script lang="ts">
import { useDraft, sameAddress } from '../../list-transfer-multi/draft'
import type { Sku } from '../../simple/stock'
import type { Destination } from '../../simple/receive'
import type { ReceiptPickerScope } from '../../receipt-split/registry'
import type { Choice } from './directory'

// Address edits live only for the open receipt or transfer.
const completedSites=new WeakMap<ReturnType<typeof useDraft> | ReceiptPickerScope,Choice>()

// Remember additions only for the current SKU during this offline preview.
const drafts=new WeakMap<Sku,ReturnType<typeof useDraft>>()
function forProduct(product:Sku) {
  const draft=drafts.get(product) ?? useDraft(product,false)
  drafts.set(product,draft)
  return draft
}
</script>
<script setup lang="ts">
import { computed, reactive, ref, watch, nextTick } from 'vue'
import { Cascader as TCascader } from 'tdesign-vue-next'
import { SearchIcon } from 'tdesign-icons-vue-next'
import { AdminFormDialog, adminFeedback } from '@/components/foundation'
import { formConfirmation, operationConfirmation } from '@/components/foundation/actions/confirmation'
import { chinaRegionKeys, chinaRegionOptions, getChinaRegionLabel } from '@/utils/chinaRegions'
import { lookup } from '../../receipt/locations'
import OrganisationSelect from '../../receipt/OrganisationSelect.vue'
import { checklistPlan, usePlan } from '../plans'
import { categories, directory, matches, choice, type AddressParts } from './directory'
import LocationOption from './LocationOption.vue'
import { siteType } from './catalog'
import SiteChecklist from './SiteChecklist.vue'
import SiteAddress from './SiteAddress.vue'
import './picker.css'

const props=defineProps<{
  product:Sku; example?:boolean; allocation?:ReturnType<typeof useDraft>; receipt?:ReceiptPickerScope
}>()
const emit=defineEmits<{close:[addedId?:number]; add:[destinations:Destination[]]}>()
// First receipts have no stock or transfer origin. Only a transfer needs an allocation draft.
const transfer=props.receipt ? undefined : props.allocation ?? forProduct(props.product)
const draft=props.receipt ?? transfer!
const from=transfer?.addingFrom ?? transfer?.current.name ?? ''
const integrated=!!(props.receipt || props.allocation)
const plan=integrated ? ref(checklistPlan) : usePlan()
const placeLabel=props.receipt ? '入库地点' : '调入地点'
const action=props.receipt ? formConfirmation('create') : operationConfirmation('添加')
// Keep address edits in this draft. Never write to the shared location directory.
const locations=reactive(directory.filter(item=>!draft.conflict(item.target,from))
  .map(item=>({...item,target:{...item.target}})))
// The original directory has no missing addresses. Only 05 includes this example.
const completed=completedSites.get(draft) ?? reactive(choice('仓库','',{
  place:'装点猫仓库',site:'泉州备货仓',organisation:'',address:'',
}))
// Keep edits separate until the picker is confirmed.
const unlisted=reactive({...completed,target:{...completed.target}})
const pending=ref<Choice>()
const checklist=computed(()=>plan.value.id==='05')
const eligible=(item:Choice)=>!checklist.value || !!siteType(item)
const preset=!integrated && new URLSearchParams(location.search).get('sample')==='selected'
const picked=ref<Choice[]>(preset?locations.filter(item=>
  eligible(item) && ['泉州旗舰店','水头成品库','晋江万达店'].includes(item.target.site)):[])
const ids=computed(()=>new Set(picked.value.map(item=>item.id)))
const query=ref('')
const only=ref(false)
const manual=ref(false)
const other=reactive({organisation:'',region:'',street:''})
const extra=computed(()=>{
  const org=lookup(other.organisation)
  const region=getChinaRegionLabel(other.region)
  if(!org || !region || !other.street.trim()) return
  return choice(org.kind,org.name,{place:'供应商',organisation:org.key,site:'其他',address:region+other.street.trim()})
})
const conflict=computed(()=>{
  const dest=extra.value?.target
  if(!dest) return ''
  if(picked.value.some(item=>sameAddress(item.target.address,dest.address))) return '该地址已在已选地点中'
  return draft.conflict(dest,from)
})
const disabled=computed(()=>!!pending.value || (manual.value ? !extra.value || !!conflict.value : !picked.value.length))
const choices=computed(()=>{
  if((!checklist.value && !ids.value.has(unlisted.id)) || draft.conflict(unlisted.target,from)) return locations
  return [...locations,unlisted]
})
const filtered=computed(()=>choices.value.filter(item=>(!only.value || ids.value.has(item.id)) && matches(item,query.value)))
const width=computed(()=>{
  if(!checklist.value) return 'min('+(manual.value?656:plan.value.width)+'px, 94vw)'
  return 'min('+plan.value.width+'px, var(--picker-max))'
})
const sections=computed(()=>categories.map(category=>({
  category, items:filtered.value.filter(item=>item.category===category),
})).filter(section=>section.items.length))
const units=computed(()=>sections.value.map(section=>({
  category:section.category,rows:Array.from(new Set(section.items.map(item=>item.owner)),owner=>({
    owner,items:section.items.filter(item=>item.owner===owner),
  })),
})))
// Keep the search field still as matches narrow down inside the centered dialog.
const workspace=ref<HTMLElement>()
const searchHeight=ref<string>()
watch(()=>!!query.value || only.value,filtering=>{
  searchHeight.value=filtering && workspace.value ? workspace.value.clientHeight+'px' : undefined
})
const scroll=ref<HTMLElement>()
const active=ref('')
function preventSearchSubmit(e:KeyboardEvent){
  if(e.target instanceof HTMLInputElement) e.preventDefault()
}
function followScroll(){
  const box=scroll.value
  if(!box || plan.value.id!=='04') return
  const groups=Array.from(box.querySelectorAll<HTMLElement>('[data-section]'))
  const top=box.getBoundingClientRect().top
  const last=box.scrollTop>0 && box.scrollTop + box.clientHeight >= box.scrollHeight - 2
  const current=last?groups.at(-1):groups.find(group=>group.getBoundingClientRect().bottom>top+8)
  active.value=current?.dataset.section??''
}
function jump(label:string){
  const group=scroll.value?.querySelector<HTMLElement>('[data-section="'+label+'"]')
  if(group && scroll.value) scroll.value.scrollTop+=group.getBoundingClientRect().top-scroll.value.getBoundingClientRect().top
}
watch([plan,query,only,manual],async()=>{
  await nextTick()
  if(scroll.value) scroll.value.scrollTop=0
  followScroll()
},{immediate:true})
watch(plan,next=>{
  if(next.id==='05') {
    // A location chosen in a historical comparison must also qualify for the new catalog.
    picked.value=picked.value.filter(eligible)
    only.value=false
    manual.value=false
  }
  pending.value=undefined
})
function keepAddress(parts:AddressParts) {
  const item=pending.value
  if(!item) return
  const firstEntry=!item.manualAddress
  item.manualAddress=parts
  item.target.address=getChinaRegionLabel(parts.region)+parts.street
  pending.value=undefined
  // Editing an existing address never changes the selection.
  if(firstEntry && !ids.value.has(item.id)) toggle(item)
}
function toggle(item:Choice){
  if(ids.value.has(item.id)) picked.value=picked.value.filter(other=>other.id!==item.id)
  else if(!item.target.address?.trim()) pending.value=item
  else picked.value.push(item)
  if(!picked.value.length) only.value=false
}
function clear(){
  picked.value=[]
  only.value=false
}
function confirm(){
  if(disabled.value) return
  const selected=picked.value.slice()
  if(manual.value && extra.value) selected.push(extra.value)
  const destinations=selected.map(item=>{
    if(!integrated || item.id!==unlisted.id) return item.target
    completed.manualAddress=item.manualAddress
    completed.target.address=item.target.address
    completedSites.set(draft,completed)
    return completed.target
  })
  if(!transfer) {
    emit('add',destinations)
    return
  }
  let addedId:number|undefined
  for(const target of destinations) {
    transfer.openTarget()
    addedId=transfer.destination(target)
  }
  if(props.allocation) {
    emit('close',addedId)
    return
  }
  emit('close')
  adminFeedback.success('已添加 '+selected.length+' 处调入地点')
}
</script>

<template>
  <AdminFormDialog visible :header="receipt?'新增地点':'添加调入地点'" :data="other" form-layout="custom"
    :confirmation="action" :confirm-function="receipt?'create':'submit'" :confirm-btn="{disabled}"
    dialog-class-name="target-dialog" :width="width" :close-on-esc-keydown="!pending"
    :close-on-overlay-click="!pending" @close="!pending && emit('close')" @confirm="confirm">
    <section class="target-picker" :data-plan="plan.id">
      <div v-if="!checklist" class="target-top" @keydown.enter="preventSearchSubmit">
        <div class="target-from">调出位置 <strong>{{from}}</strong></div>
        <t-input v-if="!manual" v-model="query" clearable aria-label="搜索调入地点"
          placeholder="请输入地点名称/供应商/租户/地址">
          <template #prefix-icon><SearchIcon/></template>
        </t-input>
        <t-link theme="primary" hover="color" href="#" @click.prevent="manual=!manual">
          {{manual?'返回地点列表':'其他地址'}}
        </t-link>
      </div>

      <div v-if="manual" class="manual-target">
        <t-form-item label="存放单位" required-mark>
          <OrganisationSelect title="存放单位" v-model="other.organisation"/>
        </t-form-item>
        <t-form-item label="省市区" required-mark>
          <TCascader v-model="other.region" :options="chinaRegionOptions" :keys="chinaRegionKeys"
            clearable filterable placeholder="请选择省市区"/>
        </t-form-item>
        <t-form-item label="详细地址" required-mark :status="conflict?'error':'default'" :tips="conflict">
          <t-input v-model="other.street" clearable :maxlength="200" placeholder="请输入详细地址"/>
        </t-form-item>
        <div v-if="picked.length" class="target-note">确认后将同时添加列表中已选的 {{picked.length}} 处地点</div>
      </div>

      <template v-else>
        <SiteChecklist v-if="checklist" :place-label="placeLabel" :locations="choices" :picked="picked" :selected="ids"
          v-model:query="query" @toggle="toggle" @edit="pending=$event" @clear="clear"/>
        <div v-else class="target-work" ref="workspace" :style="{height:searchHeight}">
          <nav v-if="plan.id==='04' && filtered.length" class="target-index" aria-label="定位分类">
            <t-button v-for="s in sections" :key="s.category" variant="text" :aria-current="active===s.category?'location':undefined"
              :theme="active===s.category?'primary':'default'" @click="jump(s.category)">
              {{s.category}}<span>{{s.items.length}}</span>
            </t-button>
          </nav>
          <div class="target-scroll" ref="scroll" @scroll="followScroll">
            <div v-if="!filtered.length" class="target-empty">
              <span>{{query?'未找到匹配的调入地点':'暂无可选的调入地点'}}</span>
              <t-link v-if="query || only" theme="primary" href="#" @click.prevent="query='';only=false">显示全部</t-link>
            </div>
            <table v-else-if="plan.id==='03'" class="unit-list" aria-label="按存放单位选择调入地点">
              <colgroup><col><col><col></colgroup>
              <thead><tr><th>分类</th><th>存放单位</th><th>调入位置</th></tr></thead>
              <tbody v-for="unit in units" :key="unit.category" :data-section="unit.category">
                <tr v-for="(row,i) in unit.rows" :key="row.owner">
                  <th v-if="!i" :rowspan="unit.rows.length" scope="rowgroup">{{unit.category}}</th>
                  <td>{{row.owner||'装点猫'}}</td>
                  <td><div class="unit-choices">
                    <LocationOption v-for="item in row.items" :key="item.id" :item="item" :checked="ids.has(item.id)"
                      hide-owner @toggle="toggle(item)"/>
                  </div></td>
                </tr>
              </tbody>
            </table>
            <div v-else class="target-sections">
              <section v-for="s in sections" :key="s.category" :data-section="s.category" :aria-label="s.category">
                <h3>{{s.category}} <span>{{s.items.length}} 处</span></h3>
                <div class="target-choices">
                  <LocationOption v-for="item in s.items" :key="item.id" :item="item" :checked="ids.has(item.id)"
                    :address="plan.id==='04' || (plan.id==='02' && !item.owner)" @toggle="toggle(item)"/>
                </div>
              </section>
            </div>
          </div>
        </div>
        <div v-if="plan.id!=='05'" class="target-total" aria-live="polite">
          <span>已选 <b>{{picked.length}}</b> 处</span>
          <span v-if="picked.length && !only" class="target-names">{{picked.slice(0,3).map(it=>it.target.site).join('、')}}{{picked.length>3?' 等':''}}</span>
          <t-link v-if="picked.length || only" theme="primary" href="#" hover="color" @click.prevent="only=!only;query=''">
            {{only?'显示全部':'查看已选'}}
          </t-link>
          <t-link v-if="picked.length" theme="default" href="#" hover="color" @click.prevent="clear">清空</t-link>
        </div>
      </template>
    </section>
  </AdminFormDialog>
  <SiteAddress v-if="pending" :place-label="placeLabel" :location="pending"
    @cancel="pending=undefined" @save="keepAddress"/>
</template>
