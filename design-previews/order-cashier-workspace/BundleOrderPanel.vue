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
                  <div class="cashier-order-line__name">
                    <span class="bo-name" :title="line.name">{{ line.name }}</span>
                    <t-tag v-if="!line.specId" size="small" variant="light">手动添加</t-tag>
                  </div>
                  <span class="bo-meta" :title="line.specification">{{ line.specification }}</span>
                </div>
                <div class="cashier-order-line__unit">
                  <span class="bo-meta cashier-order-line__unit-price">
                    单价 <span class="number">{{ money(line.cents) }}</span>
                  </span>
                  <button
                    type="button"
                    class="cashier-custom-toggle"
                    :aria-pressed="Boolean(line.customized)"
                    data-order-control
                    @click="$emit('customize', line.id, { customized: !line.customized })"
                  >
                    <CheckIcon v-if="line.customized" aria-hidden="true" />
                    定制
                  </button>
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
                data-order-control
                :value="line.quantity"
                :min="1"
                :max="line.quantityLimit"
                :step="1"
                :decimal-places="0"
                :disabled="line.fixedQuantity"
                size="small"
                align="center"
                :aria-label="line.name + ' ' + line.specification + ' 数量'"
                @change="(value: string | number) => $emit('quantity', line.id, value)"
              />
            </div>
            <label v-if="line.customized" class="cashier-custom-note" data-order-control>
              <span>定制要求 <small>选填</small></span>
              <t-textarea
                :value="line.customizationNote ?? ''"
                :autosize="{ minRows: 1, maxRows: 3 }"
                placeholder="请输入客户确认的尺寸、材质或服务要求"
                @change="(value) => $emit('customize', line.id, { customizationNote: String(value) })"
              />
            </label>
          </li>
        </ul>
        <div v-else class="ds-empty-drop">
          <DragMoveIcon aria-hidden="true" />
          <p>将规格卡片拖到这里</p>
        </div>
      </div>
      <footer class="cashier-members-actions">
        <t-button theme="default" variant="text" size="small" aria-haspopup="dialog" @click="$emit('note')">订单备注</t-button>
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
        <t-button theme="default" variant="text" size="large" @click="$emit('exit')">退出（或按ESC键）</t-button>
        <t-button size="large" :disabled="!lines.length" @click="$emit('review')">核对订单 <ChevronRightIcon aria-hidden="true" /></t-button>
      </div>
    </footer>
  </aside>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { CheckIcon, ChevronRightIcon, DragMoveIcon } from 'tdesign-icons-vue-next';
import ProductPicture from './ProductPicture.vue';
import { money, type OrderLine } from './model';

const props = defineProps<{
  lines: OrderLine[];
  total: number;
  dropActive: boolean;
  incoming: boolean;
}>();
const emit = defineEmits<{
  remove: [id: string];
  quantity: [id: string, value: string | number];
  customize: [id: string, change: Pick<OrderLine, 'customized' | 'customizationNote'>];
  'manual-add': [];
  note: [];
  exit: [];
  review: [];
  'drag-start': [event: DragEvent, line: OrderLine];
  'drag-end': [];
  'drag-over': [event: DragEvent];
  'drag-leave': [event: DragEvent];
  'drop-spec': [event: DragEvent];
}>();

const quantity = computed(() => props.lines.reduce((count, line) => count + line.quantity, 0));
const controlPointerLine = ref<string | null>(null);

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
