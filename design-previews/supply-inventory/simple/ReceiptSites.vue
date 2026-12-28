<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { Cascader as TCascader, Checkbox as TCheckbox } from 'tdesign-vue-next'
import { AddIcon, LocationIcon, MinusCircleIcon } from 'tdesign-icons-vue-next'
import DecimalInput from '@/components/DecimalInput.vue'
import { chinaRegionKeys, chinaRegionOptions } from '@/utils/chinaRegions'
import OrganisationSelect from '../receipt/OrganisationSelect.vue'
import { asOptions, lookup, places } from '../receipt/locations'
import { chooseSite, chooseUnit, selectRow, useReceiptBatch, type ReceiptRow } from './receiptBatch'
import type { Sku } from './stock'

const props=defineProps<{product:Sku;provider:string;attempted:boolean}>()
const {rows,existing,selected,summary,options,choosePlace,add}=useReceiptBatch(props.product,()=>props.provider)
const placeOptions=asOptions([...places])
const selectedCount=computed(()=>existing.value.filter(row=>row.selected).length)
const form=ref<HTMLElement>()
const amount=computed(()=>summary.value.amount)
const entries=computed(()=>summary.value.entries)
// A long batch can leave the first invalid row above the visible part of the dialog.
async function revealError(){
  await nextTick()
  const first=form.value?.closest('form')?.querySelector('.t-form-item-tips, .receipt-sites .error')
  first?.closest('.t-form__item, .entry, .bottom')?.scrollIntoView({block:'center'})
}
defineExpose({amount,entries,revealError})

function setQuantity(row:ReceiptRow,value:ReceiptRow['quantity']) {
  row.quantity=value
  if(value!=='' && value!==undefined) row.selected=true
}
function showQuantityError(row:ReceiptRow) {
  return props.attempted || (row.quantity!==undefined && row.quantity!=='')
}
async function addSite(){
  add()
  await nextTick()
  const last=form.value?.querySelector<HTMLElement>('[data-new-site]:last-child')
  last?.scrollIntoView({block:'nearest'})
  last?.querySelector<HTMLInputElement>('[data-place] input')?.focus({preventScroll:true})
}
</script>

<template>
  <section ref="form" class="receipt-sites" aria-label="入库地点">
    <div class="entry heading">
      <TCheckbox v-if="existing.length" :checked="selectedCount===existing.length"
        :indeterminate="!!selectedCount && selectedCount<existing.length" aria-label="全选已有地点" data-select-all
        @change="existing.forEach(row=>selectRow(row,!!$event))"/>
      <span v-else/>
      <span>存储地点</span><span class="number">当前库存</span><span>入库数量</span><span class="number">入库后库存</span>
    </div>
    <div class="entries">
      <div v-for="({row,target,placeError,quantityError,after},index) in summary.items" :key="row.id" class="entry"
        :data-existing-site="row.warehouse||undefined" :data-new-site="row.warehouse?undefined:row.id">
        <TCheckbox v-if="row.warehouse" :checked="row.selected" :aria-label="'选择'+row.warehouse"
          @change="selectRow(row,!!$event)"/>
        <t-link v-else theme="default" href="#" title="移除地点" :aria-label="'移除新增地点 '+(index+1-existing.length)"
          data-remove-site @click.prevent="rows.splice(index,1)"><MinusCircleIcon/></t-link>
        <button v-if="row.warehouse" type="button" class="site-name" :aria-pressed="row.selected"
          @click="selectRow(row,!row.selected)">
          <span>{{row.warehouse}}</span>
          <span v-if="row.address" class="address"><LocationIcon/>{{row.address}}</span>
        </button>
        <div v-else class="destination">
          <div class="pickers">
            <t-select data-place :value="row.place" :options="placeOptions" placeholder="请选择存放位置"
              @change="choosePlace(row,$event)"/>
            <OrganisationSelect v-if="row.place==='供应商'" data-organisation title="存放单位"
              :model-value="row.organisation" @update:model-value="chooseUnit(row,$event,!$event||$event===provider)"/>
            <t-select :key="row.place+'-'+row.organisation" data-site :value="row.site" :options="options(row)"
              :disabled="!row.place || (row.place==='供应商' && !row.organisation)" clearable filterable
              :placeholder="'请选择'+(row.place==='供应商'?(lookup(row.organisation)?.siteTitle??'货物存放地'):row.place||'详细位置')"
              @change="chooseSite(row,String($event??''))"/>
          </div>
          <div v-if="row.site==='其他'" class="manual">
            <TCascader data-region v-model="row.regionCode" :options="chinaRegionOptions" :keys="chinaRegionKeys"
              clearable filterable placeholder="请选择省市区"/>
            <t-input v-model="row.street" clearable :maxlength="200" placeholder="请输入详细地址"/>
          </div>
          <span v-else-if="target" class="address" data-address><LocationIcon/>{{target.address}}</span>
          <div v-if="placeError && (attempted || target)" class="error" role="alert">{{placeError}}</div>
        </div>
        <span class="number" data-current-qty>{{row.total}}</span>
        <div class="quantity" data-entry-quantity>
          <DecimalInput :model-value="row.quantity" plain :decimal-places="0" clearable placeholder="请输入入库数量"
            :input-props="{inputmode:'numeric'}" :aria-label="(row.warehouse || row.site || '新增地点')+'入库数量'"
            :status="quantityError && showQuantityError(row)?'error':undefined" @update:model-value="setQuantity(row,$event)"/>
          <div v-if="quantityError && showQuantityError(row)" class="error" role="alert">{{quantityError}}</div>
        </div>
        <span class="number" data-new-qty>{{after!==undefined && !summary.overflow?after:'—'}}</span>
      </div>
    </div>
    <div class="bottom">
      <t-link theme="primary" href="#" data-add-site @click.prevent="addSite">
        <template #prefix-icon><AddIcon/></template>新增地点
      </t-link>
      <div v-if="summary.overflow" class="error" role="alert">数量过大，请核对后再填写</div>
      <div v-else-if="attempted && !selected.length" class="error" role="alert">请选择或新增入库地点</div>
      <div v-else class="totals" data-receipt-summary aria-live="polite">
        <span>已选 {{summary.siteCount}} 处</span><span>合计入库 <strong>{{amount}}</strong> {{product.unit}}</span>
      </div>
    </div>
  </section>
</template>

<style scoped>
.receipt-sites { margin-bottom:var(--td-comp-margin-xxl); font-variant-numeric:tabular-nums; }
.entry {
  display:grid; grid-template-columns:16px minmax(0,1fr) 78px 146px 88px;
  gap:var(--td-comp-margin-xl); align-items:center;
  padding-block:var(--td-comp-paddingTB-m); border-bottom:1px solid var(--td-component-stroke);
}
.entry > * { min-width:0; }
.heading {
  position:sticky; top:0; z-index:1; background:var(--td-bg-color-container);
  padding-top:0; color:var(--td-text-color-secondary);
}
.number { text-align:right; overflow-wrap:anywhere; }
.site-name {
  display:grid; padding:0; border:0; background:none; font:inherit; color:var(--td-text-color-primary);
  text-align:left; cursor:pointer; overflow-wrap:anywhere;
}
.address,.error { font:var(--td-font-body-small); margin-top:var(--td-comp-margin-xs); }
.address { display:flex; align-items:baseline; gap:var(--td-comp-margin-xs); color:var(--td-text-color-secondary); overflow-wrap:anywhere; }
.address svg { flex:none; align-self:flex-start; margin-top:var(--td-comp-margin-xs); }
.pickers,.manual { display:grid; grid-template-columns:142px minmax(0,1fr); gap:var(--td-comp-margin-s); }
.pickers [data-organisation] + [data-site] { grid-column:1/-1; }
.manual { margin-top:var(--td-comp-margin-s); grid-template-columns:minmax(0,1fr) minmax(0,1fr); }
.error { color:var(--td-error-color); }
.bottom,.totals { display:flex; align-items:center; gap:var(--td-comp-margin-xl); flex-wrap:wrap; }
.bottom { justify-content:space-between; padding-top:var(--td-comp-paddingTB-l); }
.totals { color:var(--td-text-color-secondary); }
.totals strong { color:var(--td-brand-color); font:var(--td-font-title-medium); }
@media(max-width:840px) {
  .entry { grid-template-columns:16px minmax(0,1fr) 62px 132px 74px; gap:var(--td-comp-margin-m); }
  .pickers,.manual { grid-template-columns:minmax(0,1fr); }
}
@media(max-width:600px) {
  .entry { grid-template-columns:16px minmax(0,1fr) 124px minmax(0,1fr); gap:var(--td-comp-margin-s); }
  .heading > :nth-child(n+3) { display:none; }
  .heading > :nth-child(2),.site-name,.destination { grid-column:2/-1; }
  .number { text-align:left; }
  [data-current-qty] { grid-column:2; }
  [data-current-qty]::before,[data-new-qty]::before { display:block; font:var(--td-font-body-small); color:var(--td-text-color-secondary); }
  [data-current-qty]::before { content:'当前库存'; }
  [data-new-qty]::before { content:'入库后'; }
  .totals,.bottom { gap:var(--td-comp-margin-s); }
}
</style>
