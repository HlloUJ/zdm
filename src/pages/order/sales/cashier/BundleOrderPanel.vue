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
            :key="line.id"
            :data-order-line="line.id"
            :data-order-spec="line.specId"
            class="cashier-order-line"
            :class="{
              'cashier-order-line--unavailable': line.issue?.deleted
                || line.issue?.reason === '该商品已放入仓库'
                || line.issue?.reason === '服务已停用',
            }"
            :draggable="controlPointerLine !== line.id"
            tabindex="0"
            :aria-label="'移除 ' + line.name + ' ' + line.specification + '，按 Delete 键'"
            title="拖回待选商品区可移除"
            @pointerdown="startRowPointer($event, line.id)"
            @pointerup="controlPointerLine = null"
            @pointercancel="controlPointerLine = null"
            @dragstart="startRowDrag($event, line)"
            @dragend="$emit('drag-end')"
            @keydown.delete.self.prevent="$emit('remove', line.id)"
          >
            <div v-if="line.issue" class="cashier-order-line__issue cashier-issue" role="alert">
              <span class="ds-pull"><DragMoveIcon class="ds-grip" aria-hidden="true" />{{ line.issue.reason }}</span>
              <t-button v-if="line.issue.update && !line.issue.available" size="small" theme="primary" variant="text"
                :disabled="checking" data-order-control @click="$emit('update', line.id)">更新</t-button>
            </div>
            <div class="cashier-order-line__product">
              <div class="ds-pull">
                <DragMoveIcon class="ds-grip" aria-hidden="true" />
                <ProductPicture
                  class="bo-thumb"
                  :class="{ 'bo-thumb--service': line.kind === '服务', 'bo-thumb--manual': !line.specId }"
                  :picture="line.picture"
                />
              </div>
              <div class="cashier-order-line__description">
                <div class="bo-copy cashier-member-copy">
                  <t-tag v-if="lineProblems(issues, lines, line)" theme="danger" variant="light"
                    :title="lineProblems(issues, lines, line)">请核对商品</t-tag>
                  <span class="bo-name" :title="line.name">{{ line.name }}</span>
                  <span class="bo-meta" :title="line.specification">{{ line.specification }}</span>
                </div>
                <div class="cashier-order-line__unit">
                  <span class="bo-meta cashier-order-line__unit-price">
                    单价 <span class="number">{{ money(line.cents) }}</span>
                  </span>
                  <div class="cashier-order-line__tags">
                    <t-tag v-if="line.manualEntry ?? !line.specId" class="cashier-manual-tag" size="small" theme="warning" variant="light">手动添加</t-tag>
                    <button
                      type="button"
                      class="cashier-custom-toggle"
                      :disabled="!!line.issue"
                      :aria-pressed="Boolean(line.customized)"
                      data-order-control
                      @click="$emit('customize', line.id, !line.customized)"
                    >
                      <CheckIcon v-if="line.customized" aria-hidden="true" />
                      定制
                    </button>
                  </div>
                </div>
              </div>
            </div>
            <div class="cashier-order-line__pricing">
              <div class="cashier-order-line__subtotal">
                <small class="bo-meta">小计</small>
                <strong class="number" data-line-total>{{ money(line.cents * line.quantity) }}</strong>
              </div>
              <t-input-number
                class="cashier-order-line__quantity"
                :class="{ 'cashier-order-line__quantity--stock': line.stock != null }"
                data-order-control
                :value="emptyQuantityLine === line ? undefined : line.quantity"
                placeholder="数量"
                :min="1"
                :max="line.quantityLimit"
                :step="1"
                :decimal-places="0"
                :disabled="quantityLocked(line)"
                size="small"
                :align="line.stock == null ? 'center' : 'right'"
                :input-props="{ ariaLabel: line.name + ' ' + line.specification + ' 数量'
                  + (line.stock == null ? '' : '，可售数 ' + line.stock) }"
                :aria-label="line.name + ' ' + line.specification + ' 数量'"
                @change="changeQuantity(line, $event)"
                @blur="emptyQuantityLine === line && changeQuantity(line, 1)"
              >
                <template v-if="line.stock != null" #suffix>
                  <span class="stock-suffix" aria-hidden="true">/{{ line.stock }}</span>
                </template>
              </t-input-number>
            </div>
            <StockHint
              v-if="!line.issue && line.stock != null && (line.kind === '成品现货' || line.kind === '配件')"
              :quantity="line.quantity"
              :stock="line.stock"
              :allow-oversell="line.allowOversell"
            />
          </li>
        </ul>
        <div v-else class="ds-empty-drop">
          <DragMoveIcon aria-hidden="true" />
          <p>将规格卡片拖到这里</p>
        </div>
      </div>
      <footer class="cashier-members-actions">
        <t-button theme="default" variant="text" size="small" aria-haspopup="dialog" @click="$emit('manual-add')">手动添加</t-button>
      </footer>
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
        <t-button class="cashier-order-actions__submit" size="large" :loading="checking" :disabled="!lines.length || unavailable || checking" @click="$emit('review')">
          <template #icon><FileAddIcon aria-hidden="true" /></template>
          {{ editing ? '核对订单' : '下单' }}
        </t-button>
      </div>
    </footer>
  </aside>
</template>

<script setup lang="ts">
import { computed, ref, shallowRef } from 'vue';
import { CheckIcon, DragMoveIcon, FileAddIcon } from 'tdesign-icons-vue-next';
import type { ConfirmationIssue } from '@/services/storeSalesOrders';
import { lineProblems } from '../confirmation';
import ProductPicture from './ProductPicture.vue';
import { money, quantityLocked, type OrderLine } from './model';
import StockHint from './StockHint.vue';

const props = defineProps<{
  editing?: boolean;
  issues?: ConfirmationIssue[];
  lines: OrderLine[];
  total: number;
  dropActive: boolean;
  incoming: boolean;
  checking?: boolean;
}>();
const emit = defineEmits<{
  remove: [id: string];
  update: [id: string];
  quantity: [id: string, value: string | number];
  customize: [id: string, customized: boolean];
  'manual-add': [];
  review: [];
  'drag-start': [event: DragEvent, line: OrderLine];
  'drag-end': [];
  'drag-over': [event: DragEvent];
  'drag-leave': [event: DragEvent];
  'drop-spec': [event: DragEvent];
}>();

const unavailable = computed(() => props.lines.some(line => line.issue));
const quantity = computed(() => props.lines.reduce((count, line) => count + line.quantity, 0));
const controlPointerLine = ref<string | null>(null);

// Keep a cleared input separate from the last valid order quantity until blur.
const emptyQuantityLine = shallowRef<OrderLine>();
function changeQuantity(line: OrderLine, value: string | number | undefined) {
  if (value == null || value === '') {
    emptyQuantityLine.value = line;
    return;
  }
  emptyQuantityLine.value = undefined;
  emit('quantity', line.id, value);
}

function startRowPointer(event: PointerEvent, id: string) {
  const target = event.target;
  const inControl = target instanceof Element && target.closest('[data-order-control]');
  controlPointerLine.value = inControl ? id : null;
}
function startRowDrag(event: DragEvent, line: OrderLine) {
  if (controlPointerLine.value === line.id || event.target !== event.currentTarget) {
    event.preventDefault();
    return;
  }
  emit('drag-start', event, line);
}
</script>

<style scoped>
.cashier-order-line__pricing .cashier-order-line__quantity--stock {
  width: calc(2 * (var(--td-comp-size-xs) + var(--td-comp-margin-xs)) + 5rem);
}
.stock-suffix {
  min-inline-size: 4.5ch;
  margin-inline-start: calc(0px - var(--td-comp-paddingLR-s));
  text-align: left;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
  color: var(--td-text-color-secondary);
  user-select: none;
}
.cashier-order-line:has(.stock-hint) { row-gap: var(--td-comp-margin-xs); }
.cashier-order-line:has(.stock-hint) .cashier-order-line__product { grid-row: 1 / 3; }
</style>
