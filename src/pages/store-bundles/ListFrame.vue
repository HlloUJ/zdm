<template>
  <AdminListPage
    :tabs="tabs"
    :active-tab="activeTab"
    :filters="filters"
    :filter-values="{ keyword }"
    :actions="toolbarActions"
    selection-column-key="select"
    :selected-count="selectedCount"
    :table-props="tableProps"
    @update:filter-values="(values) => $emit('update:keyword', String(values.keyword || ''))"
    @tab-change="(value) => $emit('tab', String(value))"
    @action="toolbarAction"
    @select-change="(keys) => $emit('select', keys.map(Number))"
    @search="$emit('search')"
    @reset="$emit('reset')"
  >
    <template v-for="(_, name) in $slots" #[name]="scope"><slot :name="name" v-bind="scope ?? {}" /></template>
  </AdminListPage>
</template>
<script setup lang="ts">
import { computed } from 'vue';
import type { TableProps } from 'tdesign-vue-next';
import AdminListPage from '@/components/foundation/official/AdminListPage.vue';
import type { ListAction, ListTab } from '@/components/foundation/official/types';
import type { BundleBatchAction } from './bundleModel';
const props = defineProps<{
  tabs: ListTab[];
  activeTab: string;
  keyword: string;
  tableProps: TableProps;
  recycle: boolean;
  selectedCount: number;
  recycleCount: number;
}>();
const emit = defineEmits<{
  'update:keyword': [value: string];
  tab: [value: string];
  search: [];
  reset: [];
  create: [];
  select: [keys: number[]];
  bulk: [action: BundleBatchAction];
}>();
const filters = [{ key: 'keyword', label: '商品', searchScope: '商品名称/ID' }];
type ToolbarAction = ListAction & { id: 'create' | BundleBatchAction };
const createAction: ToolbarAction = { id: 'create', function: 'create', label: '新增组合套装', icon: 'add' };
const toolbarActions = computed<ToolbarAction[]>(() => {
  if (props.recycle)
    return [
      { id: 'restore-stock', function: 'restore-stock', label: '批量放回仓库', icon: 'rollback', batch: true },
      { id: 'purge', function: 'purge', label: '批量彻底删除', icon: 'delete', batch: true },
      {
        id: 'clear-recycle',
        function: 'clear-recycle',
        label: '清空回收站',
        icon: 'clear',
        disabled: !props.recycleCount,
      },
    ];
  return [
    createAction,
    props.activeTab === 'selling'
      ? { id: 'off-shelf', function: 'off-shelf', label: '批量下架', icon: 'download', batch: true }
      : { id: 'shelf', function: 'shelf', label: '批量上架', icon: 'upload', batch: true },
    { id: 'delete', function: 'delete', label: '批量删除', icon: 'delete', batch: true },
  ];
});
function toolbarAction(id: string) {
  const action = toolbarActions.value.find((item) => item.id === id);
  if (!action) return;
  if (action.id === 'create') emit('create');
  else emit('bulk', action.id);
}
</script>
