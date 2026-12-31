<script setup lang="ts">
import { computed, ref } from 'vue'
import { AdminFormDialog } from '@/components/foundation'
import { operationConfirmation } from '@/components/foundation/actions/confirmation'
import type { Sku } from '../stock'
import type { Destination } from '../receive'
import { readDirectory, type Choice } from './directory'
import SiteChecklist from './SiteChecklist.vue'
import './picker.css'

const props=defineProps<{directory:Sku['directory'];excluded:Set<string>;receipt?:boolean}>()
const emit=defineEmits<{close:[];add:[destinations:Destination[]]}>()
const picked=ref<Choice[]>([])
const query=ref('')
const placeLabel=props.receipt?'入库地点':'调入地点'
const action=operationConfirmation('选择')
const choices=readDirectory(props.directory,props.excluded)
const ids=computed(()=>new Set(picked.value.map(item=>item.id)))
function toggle(item:Choice){
  picked.value=ids.value.has(item.id)
    ? picked.value.filter(other=>other.id!==item.id)
    : [...picked.value,item]
}
function confirm(){
  if(picked.value.length) emit('add',picked.value.map(item=>item.target))
}
</script>

<template>
  <AdminFormDialog visible :header="receipt?'选择存储地点':'选择调入地点'" :data="{query}" form-layout="custom"
    :confirmation="action" confirm-function="submit" :confirm-btn="{disabled:!picked.length}"
    dialog-class-name="target-dialog" width="min(1476px, var(--picker-max))" close-on-overlay-click @close="emit('close')" @confirm="confirm">
    <section class="target-picker">
      <SiteChecklist :place-label="placeLabel" :locations="choices" :picked="picked" :selected="ids"
        v-model:query="query" @toggle="toggle" @clear="picked=[]"/>
    </section>
  </AdminFormDialog>
</template>
