<template>
  <AdminListPage v-if="tableProps" :tabs="tabs" :active-tab="activeTab" :filters="filters"
    :filter-values="{ keyword }" :actions="recycle ? recycleActions : actions"
    :selected-count="selectedCount" :table-props="tableProps"
    @update:filter-values="values => $emit('update:keyword', String(values.keyword || ''))"
    @tab-change="value => $emit('tab', String(value))" @action="toolbarAction" @select-change="keys => $emit('select', keys.map(Number))"
    @search="$emit('search')" @reset="$emit('reset')">
    <template v-for="(_, name) in $slots" #[name]="scope"><slot :name="name" v-bind="scope ?? {}" /></template>
  </AdminListPage>
  <section v-else class="bh-frame">
    <t-tabs v-if="tabs.length" :value="activeTab" @change="$emit('tab', String($event))">
      <t-tab-panel v-for="tab in tabs" :key="tab.value" :value="tab.value" :label="tab.label" />
    </t-tabs>
    <t-form class="zdm-admin-filter-form zdm-standard-query" :label-width="80" :data="{ keyword }" colon
      @submit="$emit('search')" @reset="$emit('reset')">
      <div class="filter-row">
        <div class="filter-fields">
          <t-form-item name="keyword" :label="filters[0].label">
            <t-input :value="keyword" clearable :placeholder="controlPlaceholder(filters[0].searchScope, 'input')"
              :data-query-search-scope="filters[0].searchScope"
              @change="$emit('update:keyword', String($event || ''))" />
          </t-form-item>
        </div>
        <div class="filter-actions">
          <t-button theme="primary" type="submit">查询</t-button>
          <t-button theme="default" type="reset">重置</t-button>
        </div>
      </div>
    </t-form>
    <AdminListToolbar :has-actions="true">
      <t-button theme="primary" @click="$emit('create')">
        <template #icon><t-icon name="add" /></template>{{ actions[0].label }}
      </t-button>
    </AdminListToolbar>
    <slot name="body" />
  </section>
</template>
<script setup lang="ts">
import { computed } from 'vue';
import type { TableProps } from 'tdesign-vue-next';
import AdminListPage from '../../src/components/foundation/official/AdminListPage.vue';
import AdminListToolbar from '../../src/components/foundation/AdminListToolbar.vue';
import { controlPlaceholder } from '../../src/utils/controlPlaceholder';
import type { ListAction, ListTab } from '../../src/components/foundation/official/types';
import { variant } from './preview-context';
import type { RecycleAction } from './fixtures';
const props = defineProps<{ tabs: ListTab[]; activeTab: string; keyword: string; tableProps?: TableProps;
  recycle: boolean; selectedCount: number; recycleCount: number }>();
const emit = defineEmits<{
  'update:keyword': [value: string]; tab: [value: string]; search: []; reset: []; create: [];
  select: [keys: number[]]; bulk: [action: RecycleAction];
}>();
const filters = [{ key: 'keyword', label: '商品', searchScope: '商品名称/ID' }];
const actions: ListAction[] = [{ id: 'create', function: 'create', label: variant === '01' ? '新增组合套装' : '新增套装', icon: 'add' }];
const recycleActions = computed<ListAction[]>(() => [
  { id: 'restore-stock', function: 'restore-stock', label: '批量放回仓库', icon: 'rollback', batch: true },
  { id: 'purge', function: 'purge', label: '批量彻底删除', icon: 'delete', batch: true },
  { id: 'clear-recycle', function: 'clear-recycle', label: '清空回收站', icon: 'clear', disabled: !props.recycleCount },
]);
function toolbarAction(id: string) {
  if (id === 'create') emit('create');
  else if (id === 'restore-stock' || id === 'purge' || id === 'clear-recycle') emit('bulk', id);
}
</script>
