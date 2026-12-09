<template>
  <t-popup
    :visible="visible"
    :popper-options="popperOptions"
    placement="bottom"
    overlay-class-name="t-tooltip t-tooltip--default spec-removal-popup"
    show-arrow
  >
    <span ref="anchor" class="spec-removal-anchor" aria-hidden="true"></span>
    <template #content>
      <div
        v-if="visible"
        ref="content"
        :role="showRemove ? 'group' : 'tooltip'"
        :aria-label="showRemove ? '已删除规格操作' : undefined"
        @focusout="handleLeave"
        @keydown.esc.stop="dismiss"
      >
        <t-space size="small" align="center">
          <span>{{ message || '供应链已删除此规格' }}</span>
          <t-button
            v-if="showRemove"
            class="spec-removal-button"
            theme="danger"
            variant="text"
            size="small"
            :disabled="disabled"
            @click="remove"
          >删除</t-button>
        </t-space>
      </div>
    </template>
  </t-popup>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, shallowRef, watch } from 'vue';
import './inline-removed-spec.css';

const props = withDefaults(defineProps<{ disabled?: boolean; message?: string; showRemove?: boolean }>(), { showRemove: true });
const emit = defineEmits<{ remove: [] }>();
const anchor = ref<HTMLElement>();
const content = ref<HTMLElement>();
const viewport = shallowRef<HTMLElement>();
const visible = ref(false);
const lastRow = ref(false);
let row: HTMLTableRowElement | null = null;

const popperOptions = computed(() => ({
  modifiers: [
    { name: 'offset', options: { offset: centerOffset } },
    { name: 'flip', options: { boundary: lastRow.value ? undefined : viewport.value } },
    { name: 'preventOverflow', options: { boundary: viewport.value, tether: false, altAxis: !lastRow.value } },
  ],
}));

function centerOffset(): [number, number] {
  const table = viewport.value;
  const point = anchor.value?.getBoundingClientRect();
  if (!table || !point) return [0, 0];
  const tableCenter = table.getBoundingClientRect().left + table.clientLeft + table.clientWidth / 2;
  return [tableCenter - point.left - point.width / 2, 0];
}

function open() {
  lastRow.value = row?.nextElementSibling === null;
  visible.value = true;
}

function handleLeave(event: MouseEvent | FocusEvent) {
  const target = event.relatedTarget;
  if (target instanceof Node &&
    (row?.contains(target) || content.value?.closest('.spec-removal-popup')?.contains(target))) return;
  visible.value = false;
}

function handleRowKey(event: KeyboardEvent) {
  if (event.key === 'Escape') visible.value = false;
  if (!props.showRemove || props.disabled || !['Enter', ' ', 'Tab'].includes(event.key) || event.shiftKey) return;
  event.preventDefault();
  open();
  const focusButton = () => {
    if (document.activeElement === row) {
      content.value?.querySelector<HTMLElement>('.spec-removal-button')?.focus({ preventScroll: true });
    }
  };
  focusButton();
  void nextTick(() => requestAnimationFrame(focusButton));
}

function dismiss() {
  row?.focus();
  visible.value = false;
}

function remove() {
  if (props.disabled) return;
  visible.value = false;
  emit('remove');
}

watch(anchor, (element, _previous, onCleanup) => {
  const target = element?.closest('tr');
  if (!target) return;
  row = target;
  viewport.value = target.closest<HTMLElement>('.t-table__content') ?? undefined;
  target.addEventListener('mouseenter', open);
  target.addEventListener('focus', open);
  target.addEventListener('mouseleave', handleLeave);
  target.addEventListener('blur', handleLeave);
  target.addEventListener('keydown', handleRowKey);
  onCleanup(() => {
    target.removeEventListener('mouseenter', open);
    target.removeEventListener('focus', open);
    target.removeEventListener('mouseleave', handleLeave);
    target.removeEventListener('blur', handleLeave);
    target.removeEventListener('keydown', handleRowKey);
  });
}, { flush: 'post' });

watch(content, (element, _previous, onCleanup) => {
  const overlay = element?.closest<HTMLElement>('.spec-removal-popup');
  if (!overlay) return;
  overlay.addEventListener('mouseleave', handleLeave);
  onCleanup(() => overlay.removeEventListener('mouseleave', handleLeave));
}, { flush: 'post' });
</script>

<style scoped>
.spec-removal-anchor {
  position: absolute;
  inset-inline-start: 50%;
  inset-block-end: 0;
  inline-size: 1px;
  block-size: 0;
  pointer-events: none;
}
:global(.t-tooltip.spec-removal-popup[data-popper-placement] > .t-popup__content) {
  margin-block: 0;
}
:global(.spec-removal-popup.t-popup--animation-leave-active) {
  display: none;
}
:global(.spec-removal-popup .t-popup__arrow) {
  left: 50% !important;
  margin-left: -4px !important;
}
.spec-removal-button {
  --td-error-color: var(--td-error-color-5);
  --td-error-color-hover: var(--td-error-color-4);
}
</style>
