<template>
  <t-space v-if="direct" :size="2" align="center" class="bh-actions">
    <template v-if="bundle.shelf === 'recycle'">
      <t-button :theme="buttonTheme('restore-stock')" variant="text" size="small" @click="$emit('action', 'restore-stock', bundle)">返回仓库</t-button>
      <t-button :theme="buttonTheme('purge')" variant="text" size="small" @click="$emit('action', 'purge', bundle)">彻底删除</t-button>
    </template>
    <template v-else>
      <t-button :theme="buttonTheme(shelfAction)" variant="text" size="small" @click="$emit('action', shelfAction, bundle)">{{ bundle.shelf === 'warehouse' ? '上架' : '下架' }}</t-button>
      <t-button theme="primary" variant="text" size="small" @click="$emit('action', 'edit', bundle)">编辑</t-button>
      <t-button theme="danger" variant="text" size="small" @click="$emit('action', 'delete', bundle)">删除</t-button>
    </template>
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
import { buttonTheme } from '../../src/components/foundation/actions/buttonFunctions';
import { summary, type Bundle, type BundleAction } from './fixtures';
const props = defineProps<{ bundle: Bundle; direct?: boolean }>();
const shelfAction = computed(() => props.bundle.shelf === 'selling' ? 'off-shelf' : 'shelf');
const emit = defineEmits<{ action: [type: BundleAction, bundle: Bundle] }>();
const options = computed(() => [
  { content: props.bundle.shelf === 'selling' ? '停用' : '启用', value: shelfAction.value },
  { content: '删除', value: 'delete', theme: 'error' },
]);
function select(option: { value?: string | number | Record<string, unknown> }) {
  if (option.value === 'shelf' || option.value === 'off-shelf' || option.value === 'delete') emit('action', option.value, props.bundle);
}
</script>
