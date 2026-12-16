<template>
  <div class="admin-layout">
    <AdminTopNav />
    <div class="admin-shell">
      <AdminSideMenu />
      <main class="page">
        <section class="filter-card">
          <t-form class="zdm-admin-filter-form zdm-standard-query" label-width="80px" :data="searchForm" colon>
            <div class="filter-row">
              <div class="filter-fields">
                <t-form-item label="级别名称" name="name"
                  ><t-input v-model="searchForm.name" clearable placeholder="请输入级别名称"
                /></t-form-item>
                <t-form-item label="状态" name="status" class="zdm-status-filter status-filter">
                  <t-select v-model="searchForm.status" clearable placeholder="请选择状态">
                    <t-option label="启用" value="normal" /><t-option label="停用" value="disabled" />
                  </t-select>
                </t-form-item>
              </div>
              <div class="filter-actions">
                <t-button :theme="buttonTheme('search')" @click="handleSearch"
                  ><template #icon><t-icon name="search" /></template>查询</t-button
                >
                <t-button :theme="buttonTheme('reset')" variant="base" @click="handleReset"
                  ><template #icon><t-icon name="refresh" /></template>重置</t-button
                >
              </div>
            </div>
          </t-form>
        </section>
        <section class="table-card">
          <AdminListToolbar :has-actions="canCreate"
            ><t-button v-if="canCreate" :theme="buttonTheme('create')" @click="openCreate"
              ><template #icon><t-icon name="add" /></template>新增</t-button
            ></AdminListToolbar
          >
          <t-table
            row-key="id"
            :data="pageData"
            :columns="columns"
            :loading="contentLoading"
            :class="{ 'zdm-row-sort-table': canSort }"
            :drag-sort="canSort ? 'row' : undefined"
            :drag-sort-options="{
              animation: 200,
              filter: 'a, button, input, textarea, select, .t-link, .t-select, .t-checkbox, .t-switch',
              preventOnFilter: false,
            }"
            hover
            table-layout="fixed"
            @drag-sort="handleDragSort"
          >
            <template #dragTitle><t-icon name="move" title="拖拽排序" /></template>
            <template #drag><t-icon name="move" title="拖拽排序" /></template>
            <template #index="{ rowIndex }">{{
              (pagination.current - 1) * pagination.pageSize + rowIndex + 1
            }}</template>
            <template #status="{ row }">
              <t-tag :theme="row.status === 'normal' ? 'success' : 'danger'" variant="light">{{
                row.status === 'normal' ? '启用' : '停用'
              }}</t-tag>
            </template>
            <template v-for="item in visiblePrices" :key="item.key" #[item.key]="{ row }">
              {{ row.coefficients?.[item.key] ?? '—' }}
              <t-tag v-if="row.pendingPrices?.includes(item.key)" theme="warning" variant="light">待核实</t-tag>
            </template>
            <template #operation="{ row }">
              <div class="table-actions">
                <t-link v-if="canEdit || editablePrices(row).length" :theme="buttonTheme('edit')" hover="color" @click="openEdit(row)">编辑</t-link>
                <t-link
                  v-if="canToggle"
                  :theme="buttonTheme(row.status === 'normal' ? 'disable' : 'enable')"
                  hover="color"
                  @click="openConfirm(row, row.status === 'normal' ? 'disable' : 'enable')"
                  >{{ row.status === 'normal' ? '停用' : '启用' }}</t-link
                >
                <t-link
                  v-if="canDelete"
                  :theme="buttonTheme('delete')"
                  hover="color"
                  :disabled="operations.pending(`delete:${row.id}`)"
                  @click="openConfirm(row, 'delete')"
                  ><template #prefix-icon>
                    <span class="row-loading-slot">
                      <t-loading v-if="operations.checkingIndicator(`delete:${row.id}`)" size="small" />
                    </span>
                  </template>删除</t-link
                >
              </div>
            </template>
          </t-table>
          <AdminPagination
            v-model:current="pagination.current"
            v-model:page-size="pagination.pageSize"
            :total="filteredData.length"
            :page-size-options="[10, 20, 50]"
          />
        </section>
      </main>
    </div>
    <AdminDialog
      v-model:visible="formVisible"
      :confirmation="formConfirmation(editingId ? 'edit' : 'create')"
      confirm-function="submit"
      dialog-class-name="zdm-admin-dialog zdm-admin-single-form"
      width="480px"
      :header="editingId ? '编辑门店级别' : '新增门店级别'"
      :confirm-btn="{ loading: submitLevelPending }"
      @confirm="submitLevelOnce"
      @cancel="closeForm"
      @close="closeForm"
    >
      <t-form ref="formRef" :data="formData" :rules="formRules" label-width="100px" colon>
        <t-form-item label="级别名称" name="name"
          ><t-input v-model="formData.name" :disabled="!!editingId && !canEdit" clearable placeholder="请输入级别名称"
        /></t-form-item>
        <t-form-item v-for="item in formPrices" :key="item.key" :label="item.label + '价格系数'" :name="item.key" required-mark>
          <DecimalInput v-model="formData[item.key]" plain :decimal-places="2"
            :disabled="!!editingId && !editablePrices(original).includes(item)"
            :placeholder="'请输入' + item.label + '价格系数'" />
          <template v-if="original?.pendingPrices?.includes(item.key)" #help>
            <t-checkbox v-if="editablePrices(original).includes(item)" v-model="verifiedPrices[item.key]">
              核实并按此系数补齐{{ item.label }}价格
            </t-checkbox>
            <span v-else>历史配置或自动价待核实</span>
          </template>
        </t-form-item>
        <t-form-item label="备注" name="remark"
          ><t-textarea v-model="formData.remark" :disabled="!!editingId && !canEdit" placeholder="请输入备注" :maxlength="100" :autosize="{}"
        /></t-form-item>
      </t-form>
    </AdminDialog>
    <AdminConfirmDialog
      v-model:visible="impactVisible" function="submit" action="保存价格" title="是否修改门店级别？" object-type="门店级别"
      :object-name="original?.name" :loading="submitLevelPending"
      @confirm="confirmPrices" @cancel="impactVisible = false" @close="impactVisible = false"
    >
      <p>是否修改门店级别“{{ original?.name }}”？</p>
      <p v-for="line in impactLines" :key="line">{{ line }}</p>
      <p>修改后，关联门店获取的对应商品价格将同步更新。</p>
    </AdminConfirmDialog>
    <AdminConfirmDialog
      v-model:visible="confirmVisible"
      :function="buttonFunctionFor('status', confirmType)"
      :action="confirmType === 'delete' ? '删除' : confirmType === 'disable' ? '停用' : '启用'"
      object-type="门店级别"
      :object-name="confirmRow?.name"
      :loading="operations.pending(`${confirmType}:${confirmRow?.id}`)"
      @confirm="submitConfirm"
      @cancel="confirmVisible = false"
      @close="confirmVisible = false"
    >
      <template v-if="confirmType === 'delete'">
        <p>是否删除门店级别“{{ confirmRow?.name }}”？</p>
        <p>删除后，将同步移除商品中，对应的门店级别价格（包含手动定价）。但商品信息、库存、其他门店级别价格、及历史成交记录不受影响。</p>
        <p>受影响商品范围：</p>
        <t-table
          row-key="key"
          size="small"
          bordered
          :data="prices.map(({ key, label }) => ({
            key, label: key === 'finished' ? '成品现货' : label, count: deletion?.[key]?.total,
          }))"
          :columns="[{ colKey: 'label', title: '商品类型' }, { colKey: 'count', title: '受影响数量', align: 'right' }]"
        >
          <template #count="{ row }">{{ row.count == null ? '—' : row.count + ' 条' }}</template>
        </t-table>
        <p>删除后不可恢复，请谨慎操作。</p>
      </template>
      <template v-else-if="confirmType === 'disable'">
        <p>是否停用门店级别“{{ confirmRow?.name }}”？</p>
        <p>停用后，新增门店无法选择该级别，但已关联该门店级别的商家、及商品，仍可正常运营。</p>
      </template>
      <template v-else>是否启用门店级别“{{ confirmRow?.name }}”？启用后，新增门店及门店级别变更时可以选择该级别。</template>
    </AdminConfirmDialog>
  </div>
</template>

<script setup lang="ts">
import { useServerFieldValidation } from '@/utils/serverFieldValidation';
import { useContentRequest } from '@/composables/useContentRequest';
import { usePendingAction } from '@/composables/usePendingAction';
import { getSafeErrorMessage } from '@/components/foundation/feedback/adminFeedback';
import { useOperationPreflight, requireCondition } from '@/composables/useOperationPreflight';
import { formConfirmation } from '@/components/foundation/actions/confirmation';
import { buttonTheme, buttonFunctionFor } from '@/components/foundation/actions/buttonFunctions';
import { rejectFormSubmission } from '@/utils/submitValidation';
import AdminListToolbar from '@/components/foundation/AdminListToolbar.vue';
import type { FormInstanceFunctions, FormRule, PrimaryTableCol, TableRowData } from 'tdesign-vue-next';
import { computed, onMounted, reactive, ref } from 'vue';
import DecimalInput from '@/components/DecimalInput.vue';
import AdminSideMenu from '@/components/AdminSideMenu.vue';
import AdminTopNav from '@/components/AdminTopNav.vue';
import { adminFeedback, AdminConfirmDialog, AdminDialog, AdminPagination } from '@/components/foundation';
import { hasPermission } from '@/services/adminPermissions';
import { getLoginUser } from '@/services/auth';
import {
  getPriceImpact,
  type PriceImpact,
  type Commodity,
  createStoreLevel,
  deleteStoreLevel,
  listStoreLevels,
  previewStoreLevelDisable,
  previewStoreLevelDelete,
  reorderStoreLevels,
  updateStoreLevel,
  updateStoreLevelStatus,
  type StoreLevelPayload,
  type StoreLevelRecord,
} from '@/services/storeLevels';

type LevelStatus = 'normal' | 'disabled';
type ConfirmType = 'enable' | 'disable' | 'delete';
type LevelItem = Omit<StoreLevelRecord, 'status' | 'createdAt'> & { status: LevelStatus; createdAt: string };
const operations = useOperationPreflight();
const permissionPrefix = 'admin.tenant.store-level-management';
const loginUser = computed(() => getLoginUser());
const prices = [
  { key: 'finished', label: '成品' },
  { key: 'accessory', label: '配件' },
  { key: 'slab', label: '大板' },
] as const;
const allowed = (key: Commodity, action: string) =>
  hasPermission(loginUser.value, `admin.product-data-center.markup-configuration.${key}.${action}`);
const visiblePrices = computed(() => prices.filter(({key}) => allowed(key, 'view')));
const editablePrices = (row: LevelItem | null) => visiblePrices.value.filter(({key}) =>
  row?.coefficients?.[key] != null ? allowed(key, 'edit') : row?.pendingPrices?.includes(key) && allowed(key, 'create'));
const original = ref<LevelItem | null>(null);
const formPrices = computed(() => visiblePrices.value.filter(({key}) => !original.value ||
  original.value.coefficients?.[key] != null || original.value.pendingPrices?.includes(key)));
const deletion = ref<PriceImpact>();
const impactVisible = ref(false);
const impactLines = ref<string[]>([]);
const canCreate = computed(() => prices.every(({key}) => allowed(key, 'view') && allowed(key, 'create')) && hasPermission(loginUser.value, `${permissionPrefix}.create`));
const canEdit = computed(() => hasPermission(loginUser.value, `${permissionPrefix}.edit`));
const canSort = computed(() => hasPermission(loginUser.value, `${permissionPrefix}.sort`));
const canToggle = computed(() => hasPermission(loginUser.value, `${permissionPrefix}.toggle-status`));
const canDelete = computed(() => prices.every(({key}) => allowed(key, 'delete')) && hasPermission(loginUser.value, `${permissionPrefix}.delete`));
const listRequest = useContentRequest();
const loading = listRequest.pending;
const tableData = ref<LevelItem[]>([]);
const searchForm = reactive({ name: '', status: '' });
const appliedSearchForm = reactive({ ...searchForm });
const pagination = reactive({ current: 1, pageSize: 10 });
const columns = computed<PrimaryTableCol<TableRowData>[]>(() => [
  ...(canSort.value ? [{ colKey: 'drag', title: 'dragTitle', width: 28, align: 'left' as const }] : []),
  { colKey: 'index', title: '序号', width: 88, align: 'left' },
  { colKey: 'name', title: '级别名称', minWidth: 220, align: 'left' },
  ...visiblePrices.value.map(({key, label}) => ({ colKey: key, title: label + '价格系数', width: 135 })),
  { colKey: 'storeCount', title: '关联门店数量', width: 130 },
  { colKey: 'status', title: '状态', width: 120 },
  { colKey: 'createdByName', title: '创建人', width: 120 },
  { colKey: 'createdAt', title: '创建时间', width: 180 },
  {
    colKey: 'operation',
    title: '操作',
    width: 156,
    align: 'left',
    fixed: 'right',
  },
]);
const filteredData = computed(() =>
  tableData.value.filter(
    (item) =>
      (!appliedSearchForm.name.trim() || item.name.includes(appliedSearchForm.name.trim())) &&
      (!appliedSearchForm.status || item.status === appliedSearchForm.status),
  ),
);
const pageData = computed(() =>
  filteredData.value.slice((pagination.current - 1) * pagination.pageSize, pagination.current * pagination.pageSize),
);
const formatDateTime = (value?: string) => {
  if (!value) return '-';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value.replace(/-/g, '/').replace('T', ' ').slice(0, 16);
  const pad = (num: number) => num.toString().padStart(2, '0');
  return `${date.getFullYear()}/${pad(date.getMonth() + 1)}/${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
};
const toLevelItem = (record: StoreLevelRecord): LevelItem => ({
  ...record,
  status: record.status === 'disabled' ? 'disabled' : 'normal',
  createdByName: record.createdByName ?? '-',
  createdAt: formatDateTime(record.createdAt),
  remark: record.remark ?? '',
});
const ensureCurrentPage = () => {
  pagination.current = Math.min(
    pagination.current,
    Math.max(Math.ceil(filteredData.value.length / pagination.pageSize), 1),
  );
};
const loadLevels = async () => {
  const request = listRequest.start();
  try {
    const records = (await listStoreLevels()).map(toLevelItem);
    if (!request.current()) return;
    tableData.value = records;
    ensureCurrentPage();
  } catch (error) {
    if (!request.current()) return;
    adminFeedback.error(error instanceof Error ? error.message : '门店级别列表加载失败');
  } finally {
    request.finish();
  }
};
const handleSearch = () => {
  Object.assign(appliedSearchForm, searchForm);
  pagination.current = 1;
};
const handleReset = () => {
  Object.assign(searchForm, { name: '', status: '' });
  pagination.pageSize = 10;
  handleSearch();
};
const formRef = ref<FormInstanceFunctions>();
const formVisible = ref(false);
const editingId = ref<number | null>(null);
const verifiedPrices = ref<Partial<Record<Commodity, boolean>>>({});
const formData = reactive<{name: string; remark: string} & Partial<Record<Commodity, number | string>>>({ name: '', remark: '' });
const formRules: Record<string, FormRule[]> = {
  name: [{ required: true, message: '请输入级别名称', type: 'error' }],
  remark: [{ max: 100, message: '备注最多输入100个汉字', type: 'error' }],
};
const priceChanged = (key: Commodity) => {
  const row = original.value;
  if (!row) return true;
  if (row.pendingPrices?.includes(key) && verifiedPrices.value[key]) return true;
  const value = formData[key];
  const before = row.coefficients?.[key];
  return value == null || value === '' ? before != null : before == null || Number(value) !== before;
};
for (const { key, label } of prices) {
  formRules[key] = [
    { validator: (v) => !priceChanged(key) || (v != null && v !== ''), message: '请输入' + label + '价格系数', type: 'error' },
    { validator: (v) => !priceChanged(key) || /^\d{1,3}(\.\d{1,2})?$/.test(String(v)), message: '请输入正确的价格系数', type: 'error' },
  ];
}
const openCreate = () => {
  verifiedPrices.value = {};
  original.value = null;
  for (const {key} of prices) formData[key] = undefined;
  editingId.value = null;
  Object.assign(formData, { name: '', remark: '' });
  formVisible.value = true;
};
const openEdit = (row: LevelItem) => {
  verifiedPrices.value = {};
  original.value = row;
  for (const {key} of prices) formData[key] = row.coefficients?.[key];
  editingId.value = row.id;
  Object.assign(formData, { name: row.name, remark: row.remark ?? '' });
  formVisible.value = true;
};
const closeForm = () => {
  impactVisible.value = false;
  reviewed.value = undefined;
  formVisible.value = false;
  formRef.value?.clearValidate();
};
const sorting = ref(false);
const handleDragSort = async (context: { current: LevelItem; target: LevelItem }) => {
  if (!canSort.value || sorting.value) return;
  const orderedRows = tableData.value.map((item) => ({ ...item }));
  const currentIndex = orderedRows.findIndex((item) => item.id === context.current.id);
  const targetIndex = orderedRows.findIndex((item) => item.id === context.target.id);
  if (currentIndex < 0 || targetIndex < 0 || currentIndex === targetIndex) return;
  const [currentRow] = orderedRows.splice(currentIndex, 1);
  orderedRows.splice(targetIndex, 0, currentRow);
  sorting.value = true;
  try {
    await reorderStoreLevels(orderedRows.map((item) => item.id));
    await loadLevels();
    adminFeedback.actionSuccess({ action: '更新排序', target: context.current.name });
  } catch (error) {
    adminFeedback.error(error instanceof Error ? error.message : '排序保存失败');
    await loadLevels();
  } finally {
    sorting.value = false;
  }
};
const beginSubmitLevelFeedback = useServerFieldValidation(
  () => formVisible.value, formRef,
  () => ({ ...formData }),
);
const reviewed = ref<StoreLevelPayload>();
const submitLevel = async (accepted?: StoreLevelPayload) => {
  if ((await formRef.value?.validate()) !== true) return rejectFormSubmission(formRef.value);
  const payload: StoreLevelPayload = { name: formData.name.trim(), status: 'enabled', remark: formData.remark.trim(), coefficients: {}, previousCoefficients: {} };
  const row = original.value;
  const changes = row ? editablePrices(row).filter(({ key }) => priceChanged(key)) : prices;
  for (const {key} of changes) {
    payload.coefficients[key] = Number(formData[key]);
    if (row) payload.previousCoefficients![key] = row.coefficients?.[key];
  }
  const reportFieldError = beginSubmitLevelFeedback();
  try {
    if (row && changes.length && JSON.stringify(accepted) !== JSON.stringify(payload)) {
      const counts = await getPriceImpact(row.id);
      if (!formVisible.value || row !== original.value) return;
      impactLines.value = changes.map(({key,label}) =>
        `${label}价格系数 ${row.coefficients?.[key] ?? '未配置'} → ${payload.coefficients[key]}，预计更新 ${counts[key].automatic} 条自动定价记录，保留 ${counts[key].manual} 条手动定价记录。${counts[key].missing ? "预计补齐 " + counts[key].missing + " 条缺失价格。" : ""}`);
      reviewed.value = payload;
      impactVisible.value = true;
      return;
    }
    impactVisible.value = false;
    if (editingId.value) await updateStoreLevel(editingId.value, payload);
    else await createStoreLevel(payload);
    const target = payload.name;
    closeForm();
    await loadLevels();
    if (editingId.value) adminFeedback.actionSuccess({ action: '修改', target });
    else adminFeedback.created(target);
  } catch (error) {
    if (await reportFieldError(error)) return;
    adminFeedback.error(error instanceof Error ? error.message : '操作失败');
  }
};
const confirmVisible = ref(false);
const confirmType = ref<ConfirmType>('disable');
const confirmRow = ref<LevelItem | null>(null);
const openConfirm = (row: LevelItem, type: ConfirmType) => {
  const key = `${type}:${row.id}`;
  const open = () => {
    confirmRow.value = row;
    confirmType.value = type;
    confirmVisible.value = true;
  };
  if (type === 'enable') { operations.select(key); open(); return; }
  if (type === 'delete') return operations.check(key, () => previewStoreLevelDelete(row.id), (impact) => {
    deletion.value = impact;
    open();
  });
  return operations.check(key, () => previewStoreLevelDisable(row.id).then(requireCondition), open);
};
const submitConfirm = async () => {
  if (!confirmRow.value) return;
  const target = confirmRow.value;
  const targetName = target.name;
  const action = confirmType.value === 'delete' ? '删除' : confirmType.value === 'enable' ? '启用' : '停用';
  const operationType = confirmType.value;
  await operations.execute(`${operationType}:${target.id}`, async (current) => {
    try {
      if (operationType === 'delete') {
        const deleted = await deleteStoreLevel(target.id);
        if (!current()) return;
        if (!deleted) throw new Error('门店级别未删除，请刷新后重试');
      } else await updateStoreLevelStatus(target.id, operationType === 'enable' ? 'enabled' : 'disabled');
      if (!current()) return;
      confirmVisible.value = false;
      await loadLevels();
      if (!current()) return;
      if (operationType === 'delete') adminFeedback.deleted(targetName);
      else adminFeedback.actionSuccess({ action, target: targetName });
    } catch (error) {
      if (!current()) return;
      adminFeedback.error(getSafeErrorMessage(error, '操作失败'));
    }
  });
};
onMounted(loadLevels);
operations.onInvalidate(() => {
  confirmVisible.value = false;
  confirmRow.value = null;
});

const contentLoading = listRequest.indicator;

const { pending: submitLevelPending, run: submit } = usePendingAction(submitLevel);
const submitLevelOnce = () => submit();
const confirmPrices = () => submit(reviewed.value);
</script>

<style scoped>
.filter-card,
.table-card {
  background: var(--td-bg-color-container);
  padding: var(--td-comp-paddingTB-xxl) var(--td-comp-paddingLR-xxl);
  border-radius: var(--td-radius-medium);
}
.table-card {
  margin-top: var(--td-comp-margin-xxl);
  padding: var(--td-comp-paddingTB-xxl) var(--td-comp-paddingLR-xxl);
  border-radius: var(--td-radius-medium);
}
.table-actions {
  display: flex;
  align-items: center;
  gap: var(--td-comp-margin-m) var(--td-comp-margin-l);
}
.table-toolbar {
  display: flex;
  align-items: center;
  margin-bottom: var(--td-comp-margin-xxl);
}
</style>
