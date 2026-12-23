<script setup lang="ts">
import { ref } from 'vue';
import { AddIcon, DeleteIcon, SwapIcon, BrowseIcon } from 'tdesign-icons-vue-next';
import { MessagePlugin } from 'tdesign-vue-next';
import type { Combination } from './samples';

const props = defineProps<{ item: Combination; src?: string; inline?: boolean }>();
const emit = defineEmits<{ preview: []; change: [src: string] }>();
const input = ref<HTMLInputElement>();
const menu = ref(false);
function choose() {
  menu.value = false;
  input.value?.click();
}
function selectFile(e: Event) {
  const field = e.target as HTMLInputElement;
  const file = field.files?.[0];
  field.value = '';
  if (!file) return;
  const img = new Image();
  const url = URL.createObjectURL(file);
  img.onerror = () => {
    URL.revokeObjectURL(url);
    MessagePlugin.warning('无法读取图片，请重新选择');
  };
  img.onload = () => emit('change',url);
  img.src = url;
}
function remove() {
  menu.value = false;
  emit('change','');
}
function view() {
  menu.value = false;
  emit('preview');
}
</script>

<template>
  <div class="slot" :class="{inline}" :data-slot="item.key" :data-filled="!!src">
    <input hidden ref="input" type="file" accept="image/*" :aria-label="'选择文件 '+item.label" @change="selectFile" />
    <t-popup v-if="src" v-model:visible="menu" trigger="hover" placement="bottom" :disabled="!!inline" :show-arrow="false">
      <button class="thumb" type="button" :aria-label="'预览 '+item.label" @click="view" @keydown.down.prevent="menu=true">
        <img draggable="false" :src="src" :alt="item.label" />
        <span class="hover-action"><BrowseIcon size="20px" /></span>
      </button>
      <template #content>
        <div class="slot-actions">
          <t-button size="small" variant="text" theme="primary" @click="choose"><template #icon><SwapIcon /></template>替换</t-button>
          <t-button size="small" variant="text" theme="danger" @click="remove"><template #icon><DeleteIcon /></template>删除</t-button>
        </div>
      </template>
    </t-popup>
    <button v-else type="button" class="thumb empty" :aria-label="'上传 '+item.label" @click="choose">
      <AddIcon size="20px" /><span v-if="!inline">上传</span>
    </button>
    <template v-if="inline">
      <t-link theme="primary" @click="choose">{{src?'替换':'上传图片'}}</t-link>
      <t-link v-if="src" theme="danger" @click="remove">删除</t-link>
    </template>
  </div>
</template>

<style scoped>
.slot, .slot-actions { display:flex; align-items:center; justify-content:center; gap:var(--td-comp-margin-xs) }
.slot.inline {justify-content: flex-start; gap:var(--td-comp-margin-l)}
.thumb {
  display:grid; place-items:center; align-content:center; width:var(--photo); height:var(--photo);
  padding:0; position:relative; border:0; background:var(--td-bg-color-container); overflow:hidden;
  border-radius:var(--td-radius-medium); vertical-align:middle; color:var(--td-text-color-secondary);
  cursor:zoom-in; font:var(--td-font-body-small);
}
.thumb img { display:block; width:var(--photo); height:var(--photo); object-fit:cover }
.thumb.empty {
  cursor:pointer; border:1px dashed var(--td-component-border); background:var(--td-bg-color-secondarycontainer);
  gap:var(--td-comp-margin-xxs);
}
.thumb.empty:is(:hover,:focus-visible) { border-color:var(--td-brand-color); color:var(--td-brand-color); background:var(--td-brand-color-light) }
.hover-action {position:absolute;inset:0;display:none;place-items:center;background:var(--td-mask-active);color:var(--td-text-color-anti)}
.thumb:is(:hover,:focus-visible) .hover-action {display:grid}
@media(min-width:781px) and (max-height:800px){
  .panel-1[data-level="3"] .empty span {display:none}
}
</style>
