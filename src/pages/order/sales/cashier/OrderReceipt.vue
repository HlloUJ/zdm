<template>
  <div class="receipt-preview">
    <section class="order-receipt" aria-label="订单小票">
      <div class="order-receipt__list" role="region" aria-label="商品列表" tabindex="0">
        <table class="order-receipt__items" aria-label="商品明细">
          <thead>
            <tr><th scope="col">商品明细</th><th scope="col">小计</th></tr>
          </thead>
          <tbody>
            <tr v-for="line in lines" :key="line.id">
              <td>
                <div class="order-receipt__item-name">
                  <strong>{{ line.name }}</strong>
                  <t-tag v-if="!line.specId" class="cashier-manual-tag" size="small" theme="warning" variant="light">手动添加</t-tag>
                  <t-tag v-if="line.customized" size="small" theme="primary" variant="light">定制</t-tag>
                </div>
                <p class="order-receipt__spec">{{ line.specification }}</p>
                <p class="order-receipt__calculation number">{{ money(line.cents) }} × {{ line.quantity }}</p>
              </td>
              <td class="order-receipt__subtotal number">{{ money(line.cents * line.quantity) }}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <dl class="order-receipt__totals">
        <div class="order-receipt__count">
          <dt>数量合计</dt><dd class="number">{{ quantity }}</dd>
        </div>
        <div class="order-receipt__total">
          <dt>订单总价</dt><dd class="number" data-receipt-total>{{ money(total) }}</dd>
        </div>
      </dl>

      <div v-if="note.trim() || $slots.beforeNote" class="order-receipt__note">
        <slot name="beforeNote" />
        <OrderNoteSummary v-if="note.trim()" :note="note" prefix="备注：" :removable="false" />
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import OrderNoteSummary from './OrderNoteSummary.vue';
import { money, type OrderLine } from './model';

const props = defineProps<{ lines: OrderLine[]; total: number; note: string }>();
const quantity = computed(() => props.lines.reduce((count, line) => count + line.quantity, 0));
</script>
