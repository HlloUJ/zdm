<template>
  <AdminListPage v-if="tableProps" :tabs="tabs" :active-tab="activeTab" :filters="filters"
    :filter-values="{ keyword }" :actions="actions" :table-props="tableProps"
    @update:filter-values="values => $emit('update:keyword', String(values.keyword || ''))"
    @tab-change="value => $emit('tab', String(value))" @action="$emit('create')"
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
import type { TableProps } from 'tdesign-vue-next';
import AdminListPage from '../../src/components/foundation/official/AdminListPage.vue';
import AdminListToolbar from '../../src/components/foundation/AdminListToolbar.vue';
import { controlPlaceholder } from '../../src/utils/controlPlaceholder';
import type { ListAction, ListTab } from '../../src/components/foundation/official/types';
defineProps<{ tabs: ListTab[]; activeTab: string; keyword: string; tableProps?: TableProps }>();
defineEmits<{
  'update:keyword': [value: string]; tab: [value: string]; search: []; reset: []; create: [];
}>();
const filters = [{ key: 'keyword', label: '商品', searchScope: '商品名称/ID' }];
const actions: ListAction[] = [{ id: 'create', function: 'create', label: '新增套装', icon: 'add' }];
</script>
