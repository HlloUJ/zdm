<script setup lang="ts">
import { computed, reactive } from 'vue'
import { AdminFormDialog } from '@/components/foundation'
import { count, type Sku } from './stock'
import { purchaseLabel, type SiteBalance } from './distribution'
import Product from './Product.vue'

const props=defineProps<{product:Sku;site:SiteBalance}>()
const emit=defineEmits<{close:[]}>()
const fields=reactive<{source?:string;destination?:string;quantity:string}>({
  source:props.site.rows.length===1?props.site.first.key:undefined,
  quantity:'',
})
const sources=computed(()=>props.site.rows.map(row=>({
  value:row.key, disabled:!row.available,
  label:[purchaseLabel(row.stockType),row.provider,'可调拨 '+row.available].filter(Boolean).join(' · '),
})))
const source=computed(()=>props.site.rows.find(row=>row.key===fields.source))
const destinations=computed(()=>props.product.warehouses.filter(name=>name!==props.site.warehouse)
  .map(name=>({label:name,value:name})))
const quantity=computed(()=>Number(fields.quantity))
const error=computed(()=>{
  if(!fields.quantity) return ''
  if(!/^\d+$/.test(fields.quantity) || !Number.isSafeInteger(quantity.value) || quantity.value<1)
    return '请输入大于 0 的整数'
  if(source.value && quantity.value>source.value.available)
    return '所选明细最多可调拨 '+source.value.available+' '+props.product.unit
  return ''
})
// This preview compares the two site balances without writing a stock movement.
const result=computed(()=>{
  const to=fields.destination
  if (!source.value || !to || !quantity.value || error.value) return []
  const before=count(props.product,bin=>bin.warehouse===to)
  return [
    {name:props.site.warehouse,before:props.site.total,after:props.site.total-quantity.value},
    {name:to,before,after:before+quantity.value},
  ]
})
</script>

<template>
  <AdminFormDialog visible header="调拨预览" :data="fields" confirm-function="close"
    :confirmation="{kind:'close',text:'关闭'}" :cancel-btn="null"
    width="min(658px,94vw)" :label-width="96" dialog-class-name="stock-dialog transfer-preview"
    :dialog-style="{maxHeight:'calc(100vh - 96px)',display:'flex',flexDirection:'column'}"
    :close-on-overlay-click="false" @close="emit('close')" @confirm="emit('close')">
    <div class="form-product"><Product :p="product" details/></div>
    <t-form-item label="调出地点"><span data-transfer-from>{{site.warehouse}}</span></t-form-item>
    <t-form-item label="调出库存" name="source" :required-mark="sources.length>1">
      <t-select v-if="sources.length>1" v-model="fields.source" :options="sources" placeholder="请选择调出库存"/>
      <span v-else>{{sources[0].label}}</span>
    </t-form-item>
    <t-form-item label="调入地点" name="destination" required-mark>
      <t-select v-model="fields.destination" :options="destinations" placeholder="请选择调入地点"/>
    </t-form-item>
    <t-form-item label="调拨数量" name="quantity" required-mark :status="error?'error':undefined" :tips="error">
      <t-input v-model="fields.quantity" placeholder="请输入调拨数量" :input-props="{inputmode:'numeric'}" clearable/>
    </t-form-item>
    <template #after>
      <div v-if="result.length" class="stock-effect" aria-live="polite">
        <div class="effect-rows">
          <div class="change-line" v-for="line in result" :key="line.name">
            <span>{{line.name}}</span>
            <span class="change-numbers" data-preview>
              <span>{{line.before}}</span><t-icon name="arrow-right" aria-label="变为"/><strong>{{line.after}}</strong>
            </span>
          </div>
        </div>
        <div class="effect-site">该规格总库存 {{count(product)}}，数量不变</div>
      </div>
      <span v-else class="detail-secondary">填好后可预览两处库存的变化。关闭后不保存。</span>
    </template>
  </AdminFormDialog>
</template>
