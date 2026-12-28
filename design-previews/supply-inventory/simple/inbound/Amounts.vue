<script setup lang="ts">
import { Checkbox as TCheckbox } from 'tdesign-vue-next'
import DecimalInput from '@/components/DecimalInput.vue'
import OrganisationSelect from '../../receipt/OrganisationSelect.vue'
import {lookup} from '../../receipt/locations'
import {partError,selected,selectPart,type ReceiptRow,type Portion} from '../receiptBatch'

const props=defineProps<{row:ReceiptRow;attempted:boolean;expanded?:boolean;required?:boolean}>()
const fields=[{key:'paid',title:'已购买'},{key:'unpaid',title:'未购买'}] as const
function toggle(key:'paid'|'unpaid',checked:boolean) {
  selectPart(props.row[key],checked)
  if(key==='unpaid' && !checked) props.row.provider=''
}
function enter(part:Portion,value:Portion['quantity']) {
  part.quantity=value
  if(value!=='' && value!==undefined) part.selected=true
}
</script>
<template>
  <div class="inbound-amounts" :class="{expanded}" :data-editor="row.name" role="group" :aria-label="row.name+'入库数量'">
    <div v-for="{key,title} of fields" :key="key" class="part">
      <TCheckbox :checked="row[key].selected" :aria-label="row.name+title" @change="toggle(key,!!$event)">{{title}}</TCheckbox>
      <span v-if="expanded" class="available">当前 {{row[key].stock}}</span>
      <div :data-qty="key">
        <DecimalInput :model-value="row[key].quantity" plain :decimal-places="0" clearable
          :input-props="{inputmode:'numeric'}" :aria-label="row.name+title+'入库数量'" :placeholder="expanded?'请输入入库数量':'入库数量'"
          :status="partError(row[key],attempted)?'error':undefined" @update:model-value="enter(row[key],$event)"/>
        <div v-if="partError(row[key],attempted)" class="inbound-error" role="alert">{{partError(row[key],attempted)}}</div>
      </div>
    </div>
    <div v-if="row.unpaid.selected" class="supplier">
      <span>供货方</span>
      <div>
        <OrganisationSelect v-model="row.provider" title="供货方" data-provider
          :status="attempted&&!lookup(row.provider)?'error':undefined"/>
        <div v-if="attempted&&!lookup(row.provider)" role="alert" class="inbound-error">请选择供货方</div>
      </div>
    </div>
    <div v-if="attempted && required && !selected(row)" class="select-error inbound-error" role="alert">请选择购买状态并填写入库数量</div>
  </div>
</template>
<style scoped>
.inbound-amounts {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px 20px;min-width:0}
.part,.supplier {display:grid;grid-template-columns:80px minmax(0,1fr);gap:8px;align-items:start}
.part :deep(.t-checkbox),.supplier>span,.available {min-height:32px;display:flex;align-items:center;white-space:nowrap}
.supplier,.select-error {grid-column:1/-1}
.supplier>span {color:var(--td-text-color-secondary);padding-left:22px;font:var(--td-font-body-medium)}
.supplier>span::before {content:'*';color:var(--td-error-color);margin-right:4px}
.available {color:var(--td-text-color-secondary);font:var(--td-font-body-small)}
.inbound-amounts.expanded {grid-template-columns:minmax(0,1fr);gap:18px}
.expanded .part {grid-template-columns:96px 80px minmax(0,1fr)}
.expanded .supplier {grid-template-columns:96px minmax(0,1fr)}
@media(max-width:980px){
  .inbound-amounts {column-gap:12px}
  .expanded .part {grid-template-columns:80px 64px minmax(0,1fr)}
  .expanded .supplier {grid-template-columns:80px minmax(0,1fr)}
}
@media(max-width:560px){
  .inbound-amounts {grid-template-columns:minmax(0,1fr)}
  .expanded .part {grid-template-columns:80px minmax(0,1fr)}
  .available {display:none}
}
</style>
