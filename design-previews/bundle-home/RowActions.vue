<template>
  <t-space v-if="direct" :size="2" align="center" class="bh-actions">
    <t-button theme="primary" variant="text" size="small" :disabled="recycled" @click="$emit('action', 'edit', bundle)">编辑</t-button>
    <t-button theme="primary" variant="text" size="small" :disabled="recycled" @click="$emit('action', 'toggle', bundle)">{{ bundle.enabled ? '停用' : '启用' }}</t-button>
    <t-button theme="danger" variant="text" size="small" :disabled="recycled" @click="$emit('action', 'delete', bundle)">删除</t-button>
  </t-space>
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
import { summary, type Bundle } from './fixtures';
const props = defineProps<{ bundle: Bundle; direct?: boolean }>();
const recycled = computed(() => props.bundle.shelf === 'recycle');
const emit = defineEmits<{ action: [type: 'edit' | 'toggle' | 'delete', bundle: Bundle] }>();
const options = computed(() => [
  { content: props.bundle.enabled ? '停用' : '启用', value: 'toggle' },
  { content: '删除', value: 'delete', theme: 'error' },
]);
function select(option: { value?: string | number | Record<string, unknown> }) {
  if (option.value === 'toggle' || option.value === 'delete') emit('action', option.value, props.bundle);
}
</script>
