<template>
  <aside class="order-panel" aria-label="当前订单">
    <section
      class="ds-pane ds-members-pane"
      :class="{ 'ds-drop-active': dropActive, 'cashier-order-incoming': incoming }"
      aria-labelledby="bundle-order-members"
      @dragover="$emit('drag-over', $event)"
      @dragleave="$emit('drag-leave', $event)"
      @drop="$emit('drop-spec', $event)"
    >
      <header class="ds-pane-head">
        <h3 id="bundle-order-members">已选商品</h3>
        <span class="ds-caption" aria-live="polite" data-order-count>{{ dropActive ? '松开即可加入' : lines.length + ' 项' }}</span>
      </header>
      <div class="ds-drop-surface">
        <ul v-if="lines.length" class="ds-members ds-scroll" tabindex="0" aria-labelledby="bundle-order-members">
          <li
            v-for="line in lines"
            :key="line.specId"
            :data-order-spec="line.specId"
            class="cashier-order-line"
            :class="{ 'cashier-order-line--showing-pairing': pairingSource === line.specId }"
          >
            <div class="cashier-order-line__product">
              <div
                class="ds-pull"
                draggable="true"
                tabindex="0"
                :aria-label="'移除 ' + line.product.name + ' ' + specName(line.spec) + '，按 Delete 键'"
                title="拖回待选商品区可移除"
                @dragstart="$emit('drag-start', $event, line.spec)"
                @dragend="$emit('drag-end')"
                @keydown.delete.prevent="$emit('remove', line.specId)"
              >
                <DragMoveIcon class="ds-grip" aria-hidden="true" />
                <ProductPicture class="bo-thumb" :class="{ 'bo-thumb--service': line.product.kind === '服务' }" :picture="line.product.picture" />
              </div>
              <div class="cashier-order-line__description">
                <div
                  class="bo-copy cashier-member-copy"
                  draggable="true"
                  title="拖回待选商品区可移除"
                  @dragstart="$emit('drag-start', $event, line.spec)"
                  @dragend="$emit('drag-end')"
                >
                  <span class="bo-name" :title="line.product.name">{{ line.product.name }}</span>
                  <span class="bo-meta" :title="specName(line.spec)">{{ specName(line.spec) }}</span>
                </div>
                <span class="cashier-order-line__unit bo-meta" title="单价">单价 <span class="number">{{ money(line.spec.cents) }}</span></span>
                <div v-if="pairableSpecs.has(line.specId)" class="cashier-order-line__pairing">
                  <t-button
                    class="cashier-pairing-trigger"
                    theme="primary"
                    variant="text"
                    size="small"
                    :aria-expanded="pairingSource === line.specId"
                    :aria-controls="pairingSource === line.specId ? 'catalog-pairing-results' : undefined"
                    @click="$emit('pairing', line.specId)"
                  >搭配商品 <ChevronRightIcon aria-hidden="true" /></t-button>
                </div>
              </div>
            </div>
            <div class="cashier-order-line__pricing">
              <div class="cashier-order-line__subtotal">
                <small class="bo-meta">小计</small>
                <strong class="number" data-line-total>{{ money(line.spec.cents * line.quantity) }}</strong>
              </div>
              <t-input-number
                :value="line.quantity"
                :min="1"
                :max="maxQuantity(line.spec)"
                :step="1"
                :decimal-places="0"
                :disabled="line.spec.stock === null"
                size="small"
                align="center"
                :aria-label="line.product.name + ' ' + specName(line.spec) + ' 数量'"
                @change="(value: string | number) => $emit('quantity', line.specId, value)"
              />
            </div>
          </li>
        </ul>
        <div v-else class="ds-empty-drop">
          <DragMoveIcon aria-hidden="true" />
          <p>将规格卡片拖到这里</p>
        </div>
      </div>
    </section>

    <footer class="cashier-order-footer">
      <div class="cashier-order-summary" :class="{ 'cashier-order-summary--empty': !lines.length }">
        <div class="cashier-order-summary__label">
          <span>订单总价</span>
          <span v-if="lines.length" class="bo-meta">数量合计 {{ quantity }}</span>
        </div>
        <output class="number" data-order-total aria-label="订单总价">{{ lines.length ? money(total) : '-' }}</output>
      </div>
      <div class="cashier-order-actions">
        <t-button theme="default" variant="text" size="large" @click="$emit('exit')">退出（或按ESC键）</t-button>
        <t-button size="large" :disabled="!lines.length" @click="$emit('review')">核对订单 <ChevronRightIcon aria-hidden="true" /></t-button>
      </div>
    </footer>
  </aside>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { ChevronRightIcon, DragMoveIcon } from 'tdesign-icons-vue-next';
import ProductPicture from './ProductPicture.vue';
import { maxQuantity, money, specName, type OrderLine, type Spec } from './model';

const props = defineProps<{
  lines: OrderLine[];
  total: number;
  dropActive: boolean;
  incoming: boolean;
  pairableSpecs: ReadonlySet<string>;
  pairingSource: string | null;
}>();
defineEmits<{
  pairing: [id: string];
  remove: [id: string];
  quantity: [id: string, value: string | number];
  exit: [];
  review: [];
  'drag-start': [event: DragEvent, spec: Spec];
  'drag-end': [];
  'drag-over': [event: DragEvent];
  'drag-leave': [event: DragEvent];
  'drop-spec': [event: DragEvent];
}>();

const quantity = computed(() => props.lines.reduce((count, line) => count + line.quantity, 0));
</script>
