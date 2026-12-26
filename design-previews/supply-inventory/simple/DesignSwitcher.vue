<script setup lang="ts">
import { designs } from './detail'
defineProps<{ design:number }>()
defineEmits<{ change:[value:number] }>()
</script>

<template>
  <div class="preview-controls">
    <span>模拟数据</span>
    <div class="preview-picker" data-design-switch>
      <t-select :value="design" :options="designs" aria-label="切换库存详情方案"
        :popup-props="{ overlayClassName:'stock-design-options' }" @change="$emit('change', Number($event))" />
    </div>
  </div>
</template>

<style scoped>
.preview-controls {
  display:flex; align-items:center; gap:var(--td-comp-margin-l);
  font:var(--td-font-body-small); color:var(--td-text-color-secondary);
}
.preview-picker { width:188px; }
</style>
