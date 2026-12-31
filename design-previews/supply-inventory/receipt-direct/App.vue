<script setup lang="ts">
import {ref} from 'vue'
import {listExamples} from '../simple/listData'
import {saveReceipts,type Inbound} from '../simple/receive'
import {count} from '../simple/stock'
import ReceiptDialog from './ReceiptDialog.vue'

// The outer comparison page opens a new frame for each design or sample.
const [key,sample]=location.hash.slice(1).split('/')
const variant=['11','12','13','14','15'].includes(key)?key:'11'
const product=ref(listExamples().find(item=>item.id===(sample==='first'?'C100887':'C100826'))!)
const open=ref(true)
const firstView=ref(true)
const result=ref('')
function save(entries:Inbound[]){
  const before=count(product.value)
  if(!saveReceipts(product.value,entries)) return
  const after=count(product.value)
  result.value='模拟入库 '+(after-before)+' '+product.value.unit+'，总库存 '+before+' → '+after
  open.value=false
}
function reopen(){
  firstView.value=false
  result.value=''
  open.value=true
}
</script>
<template>
  <ReceiptDialog v-if="open" :product="product" :variant="variant" :sample="firstView?sample:'blank'" @save="save" @close="open=false"/>
  <div v-else class="receipt-closed">
    <span role="status">{{result}}</span>
    <t-button @click="reopen">重新打开入库弹框</t-button>
  </div>
</template>
