<template>
  <aside class="order-panel" aria-label="当前订单">
    <section class="order-panel__members" aria-labelledby="order-members-heading">
      <header class="pane-heading">
        <h2 id="order-members-heading">已选商品</h2>
        <span class="minor number" aria-live="polite" data-order-count>{{ lines.length }} 项 · {{ count }} 件</span>
      </header>
      <slot name="staging" />
      <div class="order-panel__scroll">
        <ul v-if="lines.length" class="order-lines">
          <li v-for="line in lines" :key="line.specId" class="order-line" :data-order-spec="line.specId">
            <ProductPicture :picture="line.product.picture" />
            <div class="order-line__identity">
              <span class="order-line__name" :title="line.product.name">{{ line.product.name }}</span>
              <small class="minor" :title="specName(line.spec)">{{ specName(line.spec) }}</small>
            </div>
            <span v-if="line.spec.stock === null" class="order-line__fixed number">× 1</span>
            <t-input-number
              v-else
              class="order-line__count"
              size="small"
              :value="line.quantity"
              :min="1"
              :max="maxQuantity(line.spec)"
              :step="1"
              :decimal-places="0"
              align="center"
              :aria-label="line.product.name + ' ' + specName(line.spec) + ' 数量'"
              @change="(value: string | number) => $emit('quantity', line.specId, value)"
            />
            <t-button
              size="small"
              theme="default"
              variant="text"
              shape="square"
              :aria-label="'移除 ' + line.product.name + ' ' + specName(line.spec)"
              @click="$emit('remove', line.specId)"
            ><template #icon><DeleteIcon /></template></t-button>
          </li>
        </ul>
        <div v-else class="order-panel__empty">
          <t-empty description="选择规格后，已选商品会显示在这里" />
        </div>
      </div>
    </section>

    <section class="order-panel__prices" aria-labelledby="order-prices-heading">
      <header class="pane-heading"><h2 id="order-prices-heading">价格明细</h2></header>
      <div class="order-panel__scroll">
        <PriceTable :lines="lines" />
      </div>
    </section>

    <footer class="order-panel__total">
      <div class="order-panel__amount">
        <span>订单总价</span>
        <output class="number" aria-live="polite" data-order-total>{{ money(total) }}</output>
      </div>
      <t-button size="large" :disabled="!lines.length" @click="$emit('review')">核对订单
        <template #suffix><ChevronRightIcon /></template>
      </t-button>
    </footer>
  </aside>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { ChevronRightIcon, DeleteIcon } from 'tdesign-icons-vue-next';
import PriceTable from './PriceTable.vue';
import ProductPicture from './ProductPicture.vue';
import { maxQuantity, money, specName, type OrderLine } from './model';

const props = defineProps<{ lines: OrderLine[]; total: number }>();
defineEmits<{ remove: [id: string]; quantity: [id: string, value: string | number]; review: [] }>();
const count = computed(() => props.lines.reduce((sum, line) => sum + line.quantity, 0));
</script>
