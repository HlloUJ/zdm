<template>
  <div ref="viewport" class="cashier-dock-viewport">
    <div ref="dock" class="cashier-dock" :data-state="state" :style="dockStyle">
      <t-button
        ref="trigger"
        class="cashier-dock__button"
        aria-label="收银台"
        size="large"
        variant="text"
        block
        @pointerenter="hovering = $event.pointerType === 'mouse'"
        @pointerleave="hovering = false"
        @pointerdown="beginPress"
        @pointermove="movePress"
        @pointerup="endPress"
        @pointercancel="cancelPress"
        @lostpointercapture="cancelPress"
        @focus="focusFromKeyboard"
        @blur="keyboardFocus = false"
        @click="activate"
      >
        <span class="mascot-lockup" :class="{ 'mascot-lockup--compact': state === 'collapsed' }">
          <img class="mascot-lockup__icon" :src="mascot" alt="" width="40" height="40" draggable="false" />
          <span class="mascot-lockup__label">收银台</span>
        </span>
      </t-button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue';
import mascot from './assets/cashier-mascot.png';

const props = defineProps<{ getTopBoundary: () => number }>();
const emit = defineEmits<{ open: [] }>();
const trigger = ref<{ $el: HTMLElement }>();
defineExpose({ focus: () => trigger.value?.$el.focus() });

const viewport = ref<HTMLElement>();
const dock = ref<HTMLElement>();
const hovering = ref(false);
const keyboardFocus = ref(false);
const restingCenter = ref<number>();
const dragging = shallowRef<{ shift: number; center: number }>();
let press: {
  pointer: number;
  startX: number;
  startY: number;
  offsetX: number;
  offsetCenter: number;
  width: number;
  height: number;
} | undefined;
let dropClick = false;

const state = computed(() => {
  if (dragging.value) return 'dragging';
  return hovering.value || keyboardFocus.value ? 'expanded' : 'collapsed';
});
const dockStyle = computed(() => {
  const center = dragging.value?.center ?? restingCenter.value;
  return {
    '--cashier-center': center === undefined ? undefined : center + 'px',
    '--cashier-drag-shift': dragging.value ? dragging.value.shift + 'px' : undefined,
  };
});

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), Math.max(min, max));
}

function clampCenter(center: number, height: number) {
  const top = Math.max(0, props.getTopBoundary());
  const availableHeight = window.innerHeight - top;
  const gap = Math.min(8, Math.max(0, (availableHeight - height) / 2));
  const margin = height / 2 + gap;
  return clamp(center, top + margin, window.innerHeight - margin);
}

function beginPress(event: PointerEvent) {
  if (press || !event.isPrimary || event.button !== 0 || !dock.value) return;
  const rect = dock.value.getBoundingClientRect();
  dropClick = false;
  press = {
    pointer: event.pointerId,
    startX: event.clientX,
    startY: event.clientY,
    offsetX: event.clientX - rect.left,
    offsetCenter: event.clientY - (rect.top + rect.height / 2),
    width: rect.width,
    height: rect.height,
  };
  (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
}

function viewportWidth() {
  return viewport.value?.clientWidth ?? document.documentElement.clientWidth;
}

function movePress(event: PointerEvent) {
  if (!press) {
    if (event.pointerType === 'mouse') hovering.value = true;
    return;
  }
  if (event.pointerId !== press.pointer) return;
  if (!dragging.value && Math.hypot(event.clientX - press.startX, event.clientY - press.startY) < 5) return;
  const dockedLeft = viewportWidth() - press.width;
  dragging.value = {
    shift: clamp(event.clientX - press.offsetX, 0, dockedLeft) - dockedLeft,
    center: clampCenter(event.clientY - press.offsetCenter, press.height),
  };
  dropClick = true;
}

function endPress(event: PointerEvent) {
  if (!press || event.pointerId !== press.pointer) return;
  if (dragging.value) {
    restingCenter.value = dragging.value.center;
    hovering.value = event.pointerType === 'mouse'
      && event.clientX >= viewportWidth() - press.width
      && Math.abs(event.clientY - restingCenter.value) <= press.height / 2;
  }
  dragging.value = undefined;
  press = undefined;
}

function cancelPress(event: PointerEvent) {
  if (press && event.pointerId === press.pointer) {
    endPress(event);
    hovering.value = false;
  }
}

function focusFromKeyboard(event: FocusEvent) {
  keyboardFocus.value = (event.currentTarget as HTMLElement).matches(':focus-visible');
}

function activate(event: MouseEvent) {
  if (dropClick && event.detail !== 0) return;
  emit('open');
}

function syncPosition() {
  if (restingCenter.value !== undefined && dock.value) {
    restingCenter.value = clampCenter(restingCenter.value, dock.value.offsetHeight);
  }
}
onMounted(() => window.addEventListener('resize', syncPosition));
onBeforeUnmount(() => window.removeEventListener('resize', syncPosition));
</script>

<style scoped>
.cashier-dock-viewport {
  position: fixed;
  z-index: 40;
  inset: 0;
  overflow: clip;
  pointer-events: none;
}
.cashier-dock {
  --cashier-width: 128px;
  position: absolute;
  pointer-events: auto;
  inset-inline-end: 0;
  inset-block-start: var(--cashier-center, 57%);
  inline-size: var(--cashier-width);
  transform: translate(50%, -50%);
  transition: transform 240ms cubic-bezier(0.22, 0.8, 0.3, 1);
}
.cashier-dock[data-state='expanded'] { transform: translate(0, -50%); }
.cashier-dock[data-state='dragging'] {
  transform: translate(var(--cashier-drag-shift), -50%);
  transition: none;
}
.cashier-dock__button {
  block-size: 68px;
  min-block-size: 68px;
  padding: 0;
  border-color: transparent;
  box-shadow: none;
  touch-action: none;
  user-select: none;
  cursor: grab;
}
.cashier-dock[data-state='dragging'] .cashier-dock__button { cursor: grabbing; }
.cashier-dock__button,
.cashier-dock__button:is(:hover, :active, :focus-visible) {
  background: transparent;
  border-color: transparent;
}
.cashier-dock__button:focus-visible {
  outline: 1px solid #7589a0;
  outline-offset: -3px;
}
.cashier-dock :deep(.t-button__text) {
  display: grid;
  place-items: center;
  inline-size: 100%;
  block-size: 100%;
}
.mascot-lockup {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  color: #203852;
  font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", var(--td-font-family);
  font-size: 14px;
  font-weight: 600;
  line-height: 1.5;
  transition: transform 240ms cubic-bezier(0.22, 0.8, 0.3, 1);
}
.mascot-lockup__icon { display: block; flex: none; width: 40px; height: 40px; }
.mascot-lockup__label {
  inline-size: 3em;
  text-align: center;
  white-space: nowrap;
  transform: translateY(1px);
  transition: opacity 160ms ease-out;
}
.mascot-lockup--compact { transform: translateX(-10px); }
.mascot-lockup--compact .mascot-lockup__label { opacity: 0; }

@media (prefers-reduced-motion: reduce) {
  .cashier-dock,
  .mascot-lockup,
  .mascot-lockup__label { transition: none; }
}
</style>
