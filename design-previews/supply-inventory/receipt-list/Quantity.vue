<script setup lang="ts">
import {computed} from 'vue'
import DecimalInput from '@/components/DecimalInput.vue'
import {partError, type ReceiptRow, type Portion} from '../simple/receiptBatch'
const props=defineProps<{row:ReceiptRow;field:'paid'|'unpaid';attempted:boolean;fixed?:boolean;placeholder?:string}>()
const part=computed(()=>props.row[props.field])
const label=computed(()=>props.row.name+(props.field==='paid'?'已购买':'未购买')+'入库数量')
const error=computed(()=>partError(part.value,props.attempted))
function fill(value:Portion['quantity']){
  part.value.quantity=value
  if(value!=='' && value!==undefined) {
    props.row.included=true
    part.value.selected=true
  } else if(!props.fixed) {
    part.value.selected=false
    if(props.field==='unpaid') props.row.provider=''
  }
}
</script>
<template>
  <div :data-qty="field" class="list-qty">
    <DecimalInput :model-value="part.quantity" plain :decimal-places="0" clearable
      :placeholder="placeholder||'请输入数量'" :input-props="{inputmode:'numeric','aria-label':label}" :aria-label="label"
      :status="error?'error':undefined" @update:model-value="fill"/>
    <div v-if="error" role="alert" class="list-error">{{error}}</div>
  </div>
</template>
