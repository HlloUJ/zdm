<template>
  <div v-if="direct" class="bh-actions bh-shelf-actions">
    <t-link v-for="action in shelfActions[bundle.shelf]" :key="action" :theme="buttonTheme(action)" hover="color"
      role="button" tabindex="0" @click="act(action)" @keydown.enter.prevent="act(action)" @keydown.space.prevent="act(action)">
      {{ action === 'restore-stock' ? '返回仓库' : registry.functions[action].label }}
    </t-link>
  </div>
  <t-space v-else size="small" align="center" class="bh-actions">
    <t-link theme="primary" hover="color" @click="$emit('action', 'edit', bundle)">编辑</t-link>
    <t-dropdown :options="options" trigger="click" placement="bottom-right" @click="select">
      <t-button variant="text" size="small" :aria-label="'更多套装操作，' + summary(bundle.members)">
        更多 <t-icon name="chevron-down" />
      </t-button>
    </t-dropdown>
  </t-space>
</template>
<script setup lang="ts">
import { computed } from 'vue';
import { buttonTheme } from '../../src/components/foundation/actions/buttonFunctions';
import registry from '../../src/components/foundation/actions/button-functions.json';
import { summary, type Bundle, type BundleAction, type Shelf } from './fixtures';
const props = defineProps<{ bundle: Bundle; direct?: boolean }>();
const emit = defineEmits<{ action: [type: BundleAction, bundle: Bundle] }>();
const shelfActions: Record<Shelf, BundleAction[]> = {
  warehouse: ['shelf', 'edit', 'delete'],
  selling: ['off-shelf', 'edit', 'delete'],
  recycle: ['restore-stock', 'purge'],
};
const act = (action: BundleAction) => emit('action', action, props.bundle);
const options = computed(() => [
  props.bundle.shelf === 'selling' ? { content: '停用', value: 'off-shelf' } : { content: '启用', value: 'shelf' },
  { content: '删除', value: 'delete', theme: 'error' },
]);
function select(option: { value?: string | number | Record<string, unknown> }) {
  if (option.value === 'shelf' || option.value === 'off-shelf' || option.value === 'delete') act(option.value);
}
</script>
