<script setup lang="ts">
import {computed,reactive} from 'vue'
import {AdminFormDialog} from '@/components/foundation'
import {items,sites,labelOf,categories,siteOptions,type Product} from './model'
const props=defineProps<{p:Product|null,site?:number}>()
const emit=defineEmits(['close','save'])
const data=reactive({kind:'入库',sku:props.p?.id, site:props.site??0, to:undefined as number|undefined, qty:1, note:''})
const p=computed(()=>items.find(row=>row.id===data.sku))
const bin=computed(()=>p.value?.bins[data.site])
const outgoing=computed(()=>['调拨','出库'].includes(data.kind))
const problem=computed(()=>{
 if(!p.value||!bin.value)return '请选择销售规格'
 if(data.kind==='调拨'&&(data.to==null||data.to===data.site))return '请选择不同的调入地点'
 if(!Number.isInteger(data.qty)||data.qty<(data.kind==='盘点'?0:1))return '请填写有效数量'
 if(outgoing.value&&data.qty>bin.value.free)return '超过可售数量，已锁定的库存不能使用'
 return ''
})
</script>
<template>
  <AdminFormDialog visible header="新增库存单" :data="data" confirm-function="create" :confirmation="{kind:'form',mode:'create'}"
    :confirm-btn="{disabled:!!problem}" @update:visible="v=>{if(!v)emit('close')}" @confirm="!problem&&emit('save',data.kind)">
    <t-form-item label="单据类型" required-mark>
      <t-radio-group v-model="data.kind"><t-radio-button v-for="c in categories" :value="c" :key="c">{{c}}</t-radio-button></t-radio-group>
    </t-form-item>
    <t-form-item label="销售规格" required-mark><t-select v-model="data.sku" filterable placeholder="请选择销售规格" :options="items.map(i=>({value:i.id,label:labelOf(i)}))"/></t-form-item>
    <t-form-item :label="data.kind==='调拨'?'调出地点':'存放地点'" required-mark>
      <t-select v-model="data.site" :options="siteOptions" @change="data.to=undefined"/>
    </t-form-item>
    <t-form-item v-if="data.kind==='调拨'" label="调入地点" required-mark>
      <t-select v-model="data.to" placeholder="请选择调入地点" :options="siteOptions.filter(s=>s.value!==data.site)"/>
    </t-form-item>
    <t-form-item v-if="bin" label="当前库存">{{bin.stock}} {{p.unit}}，已锁定 {{bin.locked}} {{p.unit}}，可售 {{bin.free}} {{p.unit}}</t-form-item>
    <t-form-item :label="data.kind==='盘点'?'实盘数量':'数量'" required-mark :tips="p&&problem?problem:''">
      <t-input-number v-model="data.qty" :min="data.kind==='盘点'?0:1" :decimal-places="0" theme="normal" placeholder="请输入数量"/>
    </t-form-item>
    <t-form-item label="备注"><t-textarea v-model="data.note" placeholder="请输入备注" :maxlength="120" /></t-form-item>
    <template #after><t-alert theme="info" message="仅模拟制单，不会写入库存或生成真实单据。"/></template>
  </AdminFormDialog>
</template>
