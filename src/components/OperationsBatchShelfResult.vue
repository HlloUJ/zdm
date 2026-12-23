<template>
  <AdminDialog
    :visible="visible"
    :header="operation === '设置分类' ? '商品分类批量设置结果' : `${objectType}批量${operation}结果`"
    width="max-content"
    dialog-class-name="zdm-operation-result-dialog"
    confirm-function="close"
    :confirmation="{ kind: 'acknowledgement', action: 'productBatchShelfResult' }"
    :cancel-btn="null"
    @update:visible="emit('update:visible', $event)"
    @confirm="emit('update:visible', false)"
    @close="emit('update:visible', false)"
  >
    <t-typography-paragraph v-if="recycleRestore">
      共操作 {{ result.total }} 件商品，已放回仓库 <strong>{{ result.successCount }}</strong> 件，未放回仓库
      <t-typography-text :theme="result.failureCount ? 'warning' : 'default'" strong>{{ result.failureCount }}</t-typography-text>
      件<template v-if="unknown">，结果待确认 {{ unknown }} 件</template>。
    </t-typography-paragraph>
    <t-typography-paragraph v-else-if="unknown">
      共操作 {{ result.total }} 件商品，结果待确认 {{ unknown }} 件。
    </t-typography-paragraph>
    <t-typography-paragraph v-else
      >成功{{ operation }}{{ result.successCount }}件，失败{{ result.failureCount }}件。</t-typography-paragraph
    >
    <t-table v-if="rows.length" :data="rows" :columns="columns" row-key="key" table-layout="auto" />
  </AdminDialog>
</template>
<script setup lang="ts">
import { computed } from 'vue';
import { AdminDialog } from '@/components/foundation';
import { groupShelfFailures, type BatchShelfResult } from '@/services/operationsBatchShelf';
const props = withDefaults(defineProps<{ visible: boolean; result: BatchShelfResult; objectType?: '商品' | '大板'; operation?: '上架' | '删除' | '设置分类' | '放回仓库'; recycleRestore?: boolean }>(), {
  operation: '上架',
  objectType: '商品',
});
const emit = defineEmits<{ 'update:visible': [value: boolean] }>();
const rows = computed(() => groupShelfFailures(props.result.failures));
const unknown = computed(() => props.result.failures.filter((item) => item.code === 'UNKNOWN').length);
const columns = computed(() => [
  { colKey: 'productIds', title: '商品ID' },
  { colKey: 'reason', title: unknown.value ? '原因及处理提示' : props.recycleRestore ? '未放回仓库原因' : '失败原因' },
]);
</script>

<style>
/* Opt-in result layout only; native dialog/table typography and spacing remain intact. */
.zdm-operation-result-dialog {
  display: flex;
  flex-direction: column;
  min-width: min(480px, 90vw);
  max-width: min(960px, 90vw);
  max-height: calc(100dvh - 2 * var(--td-comp-margin-xxl));
}

.zdm-operation-result-dialog .t-dialog__header,
.zdm-operation-result-dialog .t-dialog__footer {
  flex-shrink: 0;
}

.zdm-operation-result-dialog .t-dialog__body {
  min-height: 0;
  overflow-wrap: anywhere;
}

.zdm-operation-result-dialog .t-table th {
  white-space: nowrap;
}

.zdm-operation-result-dialog .t-table td {
  white-space: normal;
  overflow-wrap: anywhere;
}
</style>
