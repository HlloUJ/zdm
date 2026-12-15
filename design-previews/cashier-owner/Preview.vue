<template>
  <main class="cashier" :data-owner-plan="plan" aria-label="收银台">
    <header class="cashier-header">
      <h1 class="cashier-header__brand"><CashierBrand /></h1>
      <div class="cashier-header__actions">
        <t-button theme="default" variant="text" size="large" @click="exit">退出（或按ESC键）</t-button>
      </div>
    </header>
    <div class="cashier__body">
      <div class="ds-workspace cashier__bundle-workspace">
        <section class="ds-pane ds-catalog-pane" aria-label="待选商品">
          <div class="catalog-controls">
            <t-input :value="product.name" size="large" readonly><template #prefix-icon><SearchIcon /></template></t-input>
          </div>
          <div class="ds-drop-surface">
            <div class="ds-scroll ds-catalog-scroll">
              <CatalogSearchResults :products="[product]" :pairings="pairings" :selected-product-id="product.id"
                :order-spec-ids="selectedIds" :can-add-spec="spec => !selectedIds.has(spec.id)" />
            </div>
          </div>
        </section>
        <BundleOrderPanel :lines="lines" :total="total" :order-note="note" :drop-active="false"
          :incoming="false" @review="review = true">
          <template #owner>
            <OwnerField v-model="owner" :staff="staff" :plan="plan" />
          </template>
        </BundleOrderPanel>
      </div>
    </div>
    <t-dialog v-model:visible="review" role="dialog" aria-label="核对订单"
      width="min(480px, 92vw)" placement="center" dialog-class-name="cashier-receipt-dialog"
      :cancel-btn="null" :close-on-overlay-click="false" confirm-btn="确认" @confirm="review = false">
      <template #header>
        <div class="review-title">核对订单<span v-if="plan === 2" class="owner-readout">{{ readout }}</span></div>
      </template>
      <OrderReceipt :lines="lines" :total="total" :note="note">
        <template v-if="plan === 1" #beforeNote>
          <div class="owner-readout cashier-footer-note__text">{{ readout }}</div>
        </template>
        <template v-if="plan === 3" #top>
          <div class="owner-readout receipt-top"><UserIcon />{{ readout }}</div>
        </template>
        <template v-if="plan === 4" #meta>
          <div class="owner-readout receipt-meta">{{ readout }}</div>
        </template>
      </OrderReceipt>
      <template v-if="plan === 5" #footer>
        <div class="review-footer">
          <span class="owner-readout">{{ readout }}</span>
          <t-button @click="review = false">确认</t-button>
        </div>
      </template>
    </t-dialog>
  </main>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { SearchIcon, UserIcon } from 'tdesign-icons-vue-next';
import CashierBrand from '@/pages/order/sales/CashierBrand.vue';
import CatalogSearchResults from '@/pages/order/sales/cashier/CatalogSearchResults.vue';
import BundleOrderPanel from '@/pages/order/sales/cashier/BundleOrderPanel.vue';
import OrderReceipt from '@/pages/order/sales/cashier/OrderReceipt.vue';
import OwnerField from './OwnerField.vue';
import { staff, loginId, product, pairings, lines, total, selectedIds } from './order';

const plan = Number(new URLSearchParams(location.search).get('plan')) || 1;
const owner = ref(loginId);
const name = computed(() => staff.find(person => person.value === owner.value)?.label);
const readout = computed(() => '订单负责人：' + name.value);
const note = '需要上门量尺';
const review = ref(false);
function exit() { location.href = 'index.html'; }
window.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !review.value && !document.querySelector('.owner-picker')) exit();
}, { capture: true });
</script>

<style>
#app { display: flex; height: 100dvh; }
.cashier-members-actions, .owner-tools, .review-footer, .receipt-top, .review-title {
  display: flex;
  align-items: center;
  gap: var(--td-comp-margin-xs);
}
.owner-tools { flex: none; }
[data-owner-plan="1"] .owner-field { margin-inline-end: auto; }
[data-owner-plan="2"] .owner-tools {
  padding-inline-start: var(--td-comp-paddingLR-s);
  border-inline-start: 1px solid var(--td-component-stroke);
}
[data-owner-plan="3"] .owner-field {
  flex-basis: 100%;
  padding-block: var(--td-comp-paddingTB-xs);
  border-block-end: 1px solid var(--td-component-stroke);
}
[data-owner-plan="4"] .owner-tools { display: contents; }
[data-owner-plan="4"] .owner-tools > :last-child { margin-inline-start: auto; }
[data-owner-plan="5"] .owner-field {
  border-block-start: 1px dashed var(--td-component-border);
  padding-block-start: var(--td-comp-paddingTB-s);
  margin-inline-end: var(--td-comp-margin-xs);
}
.owner-readout:not(.cashier-footer-note__text) { font: var(--td-font-body-medium); color: var(--td-text-color-primary); overflow-wrap: anywhere; }
.owner-readout + .cashier-footer-note { margin-block-start: var(--td-comp-margin-xs); }
.review-title { gap: var(--td-comp-margin-xl); flex-wrap: wrap; }
.review-footer { justify-content: space-between; width: 100%; }
.receipt-top {
  padding-block-end: var(--td-comp-paddingTB-m);
  border-block-end: 1px dashed var(--td-component-border);
  margin-block-end: var(--td-comp-margin-m);
}
.receipt-meta { margin-block-start: var(--td-comp-margin-s); }
@media (max-width: 1100px) {
  .cashier-members-actions .owner-field { margin-inline-end: auto; }
  [data-owner-plan="4"] .owner-tools { display: flex; }
}
</style>
