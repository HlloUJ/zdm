<script setup lang="ts">
import { ref } from 'vue'
import { ChevronDownIcon } from 'tdesign-icons-vue-next'
import { buttonTheme } from '@/components/foundation/actions/buttonFunctions'
import { lookup } from '../receipt/locations'
import { useWorkspace } from './detailState'
import { own } from './stock'
import type { SiteBalance } from './distribution'

defineProps<{site:SiteBalance}>()
const {lookUp}=useWorkspace()
const open=ref(false)
</script>

<template>
  <div v-if="site.rows.length===1" class="detail-secondary" data-purchase>
    <template v-if="site.purchased">已购买</template>
    <template v-else>未购买 · {{site.first.provider}}<span v-if="lookup(site.first.providerKey)?.tenantType">（{{lookup(site.first.providerKey)?.tenantType}}）</span></template>
  </div>
  <t-popup v-else v-model="open" trigger="click" placement="bottom-left" :show-arrow="true" :destroy-on-close="true">
    <button type="button" class="purchase-split" :aria-expanded="open" :aria-label="'查看'+site.warehouse+'购买明细'"
      @keydown.esc="open=false" data-purchase>
      <span v-if="site.purchased">已购买 {{site.purchased}} · 未购买 {{site.notPurchased}}</span>
      <span v-else>未购买 · {{site.rows.length}} 家供货方</span>
      <ChevronDownIcon aria-hidden="true"/>
    </button>
    <template #content>
      <section class="site-composition" data-composition @keydown.esc="open=false">
        <strong>{{site.warehouse}}</strong>
        <div v-for="position in site.rows" :key="position.key" class="composition-row">
          <div>
            <div>{{position.stockType===own ? '已购买' : '未购买'}} {{position.total}}</div>
            <span class="detail-secondary" v-if="position.provider">供货方 · {{position.provider}}<span v-if="lookup(position.providerKey)?.tenantType">（{{lookup(position.providerKey)?.tenantType}}）</span></span>
          </div>
          <div class="composition-numbers">
            <span>锁定 {{position.locked}}</span>
            <span :class="{'detail-zero':!position.available}">可售 {{position.available}}</span>
          </div>
          <t-space>
            <t-link :theme="buttonTheme('view')" :data-filter="position.key" :disabled="!position.locked" href="#"
              @click.prevent="lookUp(position,'orders')">查看订单</t-link>
            <t-link :theme="buttonTheme('view')" :data-ledger="position.key" href="#"
              @click.prevent="lookUp(position,'history')">变动记录</t-link>
          </t-space>
        </div>
      </section>
    </template>
  </t-popup>
</template>

<style scoped>
.purchase-split {
  display:inline-flex; align-items:center; gap:var(--td-comp-margin-xs);
  padding:0; border:0; cursor:pointer; background:transparent;
  text-align:left; color:var(--td-text-color-secondary); font:var(--td-font-body-small);
}
.purchase-split svg { font-size:var(--td-font-size-body-medium); }
.purchase-split:hover, .purchase-split:focus-visible, .purchase-split[aria-expanded="true"] { color:var(--td-brand-color); }
.purchase-split[aria-expanded="true"] svg { transform:rotate(180deg); }
.site-composition {
  min-width:420px; max-width:min(560px,80vw); max-height:50vh; overflow:auto;
  padding:var(--td-comp-paddingTB-s) var(--td-comp-paddingLR-m);
  font:var(--td-font-body-medium); color:var(--td-text-color-primary); font-variant-numeric:tabular-nums;
}
.site-composition strong { font:var(--td-font-mark-medium); }
.composition-row {
  display:grid; grid-template-columns:minmax(140px,1fr) auto auto;
  align-items:center; gap:var(--td-comp-margin-xxl); padding-top:var(--td-comp-paddingTB-l);
}
.composition-row + .composition-row { margin-top:var(--td-comp-margin-l); border-top:1px solid var(--td-component-stroke); }
.composition-numbers { display:flex; gap:var(--td-comp-margin-l); white-space:nowrap; }
</style>
