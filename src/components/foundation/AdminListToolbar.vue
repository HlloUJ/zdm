<template>
  <t-row
    v-if="hasActions || hasAuxiliary || showSelection || pageAction"
    class="table-toolbar zdm-admin-list-toolbar"
    justify="space-between"
    align="center"
  >
    <t-space class="toolbar-buttons" size="small" align="center" break-line>
      <slot />
      <span v-if="showSelection" class="selection-info">已选 {{ selectedCount }} 项</span>
    </t-space>
    <t-space v-if="hasAuxiliary || pageAction" class="zdm-admin-list-toolbar__auxiliary" size="small" align="center">
      <component :is="pageAction" v-if="pageAction" />
      <slot name="auxiliary" />
    </t-space>
  </t-row>
</template>
<script setup lang="ts">
import { computed, inject } from 'vue';
import { listToolbarAction } from './listToolbarAction';
const pageAction = inject(listToolbarAction, undefined);
const props = withDefaults(
  defineProps<{ hasActions?: boolean; hasAuxiliary?: boolean; hasBatchActions?: boolean; selectedCount?: number }>(),
  { hasActions: false, hasAuxiliary: false, hasBatchActions: false, selectedCount: 0 },
);
const showSelection = computed(() => props.hasActions && props.hasBatchActions && props.selectedCount > 0);
</script>
<style scoped>
.selection-info {
  margin-left: var(--td-comp-margin-s);
  color: var(--td-text-color-secondary);
}
</style>
