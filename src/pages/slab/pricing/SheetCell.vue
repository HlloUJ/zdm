<script setup lang="ts">
import { ref, onMounted, watch } from 'vue';
import { display } from './sheet-data';
const props = defineProps<{ value: string; label: string; hint: string; column: number; row: number; dirty: boolean; readonly?: boolean; error?: string; columns: number; rows: number }>();
const emit = defineEmits<{ write: [value: string]; leave: []; move: [r: number, c: number] }>();
const element = ref<HTMLElement>();
let lastGood = '';
const paint = () => {
  if (element.value && document.activeElement !== element.value) element.value.textContent = display(props.value);
};
onMounted(paint);
watch(() => props.value, paint);

function start() {
  if (props.readonly) return;
  const cell = element.value!;
  lastGood = props.value;
  cell.textContent = props.value;
  const selection = window.getSelection();
  selection?.selectAllChildren(cell);
}
function point(event: MouseEvent) {
  if (!props.readonly && event.button === 0 && document.activeElement !== element.value) {
    event.preventDefault();
    element.value!.focus();
  }
}
function input() {
  if (props.readonly) return;
  const cell = element.value!;
  const raw = (cell.textContent ?? '').trim().replace(/,/g, '');
  if (!/^\d{0,9}(?:\.\d{0,2})?$/.test(raw)) {
    cell.textContent = lastGood;
    window.getSelection()?.collapse(cell, cell.childNodes.length);
    return;
  }
  lastGood = raw;
  emit('write', raw === '.' || !raw ? '' : Number(raw).toFixed(2));
}
function finish() {
  emit('leave');
  if (element.value) element.value.textContent = display(props.value);
}
function atEdge(left: boolean) {
  const cell = element.value!;
  const selection = window.getSelection();
  if (!selection?.rangeCount || !cell.contains(selection.focusNode)) return false;
  const range = document.createRange();
  range.selectNodeContents(cell);
  // A newly focused, fully selected cell still supports rapid spreadsheet navigation.
  if (!selection.isCollapsed) return selection.toString() === range.toString();
  if (left) range.setEnd(selection.focusNode!, selection.focusOffset);
  else range.setStart(selection.focusNode!, selection.focusOffset);
  return range.toString().length === 0;
}
function key(event: KeyboardEvent) {
  if (props.readonly || event.isComposing) return;
  let dc = 0, dr = 0;
  if (event.key === 'Enter') dr = event.shiftKey ? -1 : 1;
  else if (event.key === 'ArrowUp') dr = -1;
  else if (event.key === 'ArrowDown') dr = 1;
  else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    if (event.shiftKey || event.altKey || event.metaKey || event.ctrlKey) return;
    const left = event.key === 'ArrowLeft';
    if (!atEdge(left)) return;
    dc = left ? -1 : 1;
  } else if (event.key === 'Tab') {
    const next = props.row * props.columns + props.column + (event.shiftKey ? -1 : 1);
    if (next < 0 || next >= props.rows * props.columns) return;
    event.preventDefault();
    emit('move', Math.floor(next / props.columns), next % props.columns);
    return;
  }
  else return;
  event.preventDefault();
  emit('move', props.row + dr, props.column + dc);
}
</script>

<template>
  <span ref="element" class="sheet-value" role="textbox" :contenteditable="readonly ? false : 'plaintext-only'" :aria-readonly="readonly" :aria-invalid="!!error" inputmode="decimal"
    :spellcheck="false" :aria-label="label + (value === '' ? '，未填写' : '')" :tabindex="readonly ? -1 : 0" :title="error || display(value)"
    :data-placeholder="hint" :data-field="column" :data-row="row" :class="{ blank: value === '', dirty }"
    @mousedown="point" @focus="start" @blur="finish" @input="input" @keydown="key" />
</template>

<style scoped>
.sheet-value {
  min-width: 0;
  height: var(--td-comp-size-l);
  background: var(--td-bg-color-secondarycontainer);
  border-radius: var(--td-radius-small);
  display: block;
  box-sizing: border-box;
  text-align: right;
  line-height: var(--td-line-height-body-small);
  padding: calc((var(--td-comp-size-l) - var(--td-line-height-body-small)) / 2) var(--td-comp-paddingLR-s);
  white-space: nowrap;
  overflow: hidden;
  outline: none;
  color: var(--td-text-color-primary);
  caret-color: var(--td-brand-color);
  cursor: text;
  scroll-margin-block-start: 40px;
  font-variant-numeric: tabular-nums;
}
.sheet-value:hover { background: var(--td-bg-color-secondarycontainer-hover); }
.sheet-value.dirty { background: var(--td-brand-color-light); color: var(--td-brand-color-active); }
.sheet-value.blank { text-align: center; }
.sheet-value.blank:not(:focus)::before {
  content: attr(data-placeholder);
  color: var(--td-text-color-placeholder);
  pointer-events: none;
}
.sheet-value:focus { outline: 2px solid var(--td-brand-color); outline-offset: -2px; }
.sheet-value[aria-readonly="true"] { cursor: default; }
.sheet-value[aria-invalid="true"] { outline: 1px solid var(--td-error-color); }
</style>
