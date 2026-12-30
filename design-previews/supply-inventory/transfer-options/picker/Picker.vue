<script setup lang="ts">
import { computed } from 'vue'
import { AdminFormDialog } from '@/components/foundation'
import { formConfirmation, operationConfirmation } from '@/components/foundation/actions/confirmation'
import type { useDraft } from '../../list-transfer-multi/draft'
import type { ReceiptPickerScope } from '../../receipt-split/registry'
import type { Destination } from '../../simple/receive'
import { checklistPlan } from '../plans'
import { readDirectory, type Choice } from './directory'
import { siteType } from './catalog'
import SiteChecklist from './SiteChecklist.vue'
import './picker.css'

const props=defineProps<{allocation?:ReturnType<typeof useDraft>; receipt?:ReceiptPickerScope}>()
const emit=defineEmits<{close:[addedId?:number]; add:[destinations:Destination[]]}>()
const picked=defineModel<Choice[]>('picked',{default:()=>[]})
const query=defineModel<string>('query',{default:''})
const placeLabel=props.receipt?'入库地点':'调入地点'
const action=props.receipt?formConfirmation('create'):operationConfirmation('添加')
const width='min('+checklistPlan.width+'px, var(--picker-max))'

// Both actions use the same source records. Only the exclusions differ.
const transfer=props.allocation
const from=transfer?.addingFrom ?? transfer?.current.name ?? ''
const choices=readDirectory().filter(item=>siteType(item) &&
  !(props.receipt ? props.receipt.conflict(item.target) : transfer?.conflict(item.target,from)))
const ids=computed(()=>new Set(picked.value.map(item=>item.id)))
function toggle(item:Choice){
  picked.value=ids.value.has(item.id)
    ? picked.value.filter(other=>other.id!==item.id)
    : [...picked.value,item]
}
function confirm(){
  if(!picked.value.length) return
  // Resolve selections by identity so only directory data reaches a receipt or transfer.
  const destinations=picked.value.map(item=>choices.find(entry=>entry.id===item.id)?.target)
  if(!transfer) {
    emit('add',destinations.filter((target):target is Destination=>!!target))
    return
  }
  let addedId:number|undefined
  for(const target of destinations) {
    if(!target) continue
    transfer.openTarget()
    addedId=transfer.destination(target)
  }
  emit('close',addedId)
}
</script>

<template>
  <AdminFormDialog visible :header="receipt?'选择存储位置':'添加调入地点'" :data="{query}" form-layout="custom"
    :confirmation="action" :confirm-function="receipt?'create':'submit'" :confirm-btn="{disabled:!picked.length}"
    dialog-class-name="target-dialog" :width="width" close-on-overlay-click @close="emit('close')" @confirm="confirm">
    <section class="target-picker" :data-plan="checklistPlan.id">
      <SiteChecklist :place-label="placeLabel" :locations="choices" :picked="picked" :selected="ids"
        v-model:query="query" @toggle="toggle" @clear="picked=[]"/>
    </section>
  </AdminFormDialog>
</template>
