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
                <t-form-item label="色系" name="name">
                  <t-input v-model="searchForm.name" clearable placeholder="请输入色系" />
                </t-form-item>
                <t-form-item label="色系分类" name="categoryId">
                  <t-select v-model="searchForm.categoryId" clearable placeholder="请选择色系分类">
                    <t-option v-for="item in categories" :key="item.id" :label="item.name" :value="item.id" />
                  </t-select>
                </t-form-item>
                <t-form-item class="zdm-status-filter" label="状态" name="status">
                  <t-select v-model="searchForm.status" clearable placeholder="请选择状态">
                    <t-option label="启用" value="normal" />
                    <t-option label="停用" value="disabled" />
                  </t-select>
                </t-form-item>
              </div>
              <div class="filter-actions">
                <t-button :theme="buttonTheme('search')" @click="handleSearch">
                  <template #icon><t-icon name="search" /></template>查询
                </t-button>
                <t-button :theme="buttonTheme('reset')" variant="base" @click="handleReset">
                  <template #icon><t-icon name="refresh" /></template>重置
                </t-button>
              </div>
            </div>
          </t-form>
        </section>

        <section class="table-card">
          <AdminListToolbar :has-actions="canCreate || canManageCategories"
            ><div class="toolbar-actions">
              <t-button v-if="canCreate" :theme="buttonTheme('create')" @click="openCreate">
                <template #icon><t-icon name="add" /></template>新增
              </t-button>
              <t-button
                v-if="canManageCategories"
                :theme="buttonTheme('color-categories')"
                variant="outline"
                @click="openCategoryManagement"
              >
                色系分类管理
              </t-button>
            </div></AdminListToolbar
          >
          <t-table row-key="id" :data="pageData" :columns="columns" :loading="contentLoading || preparation.indicator.value" hover table-layout="fixed">
            <template #index="{ rowIndex }">
              {{ (pagination.current - 1) * pagination.pageSize + rowIndex + 1 }}
            </template>
            <template #status="{ row }">
              <t-tag :theme="row.status === 'normal' ? 'success' : 'danger'" variant="light">
                {{ row.status === 'normal' ? '启用' : '停用' }}
              </t-tag>
            </template>
            <template #operation="{ row }">
              <div class="table-actions">
                <t-link v-if="canEdit" :theme="buttonTheme('edit')" hover="color" @click="openEdit(row)">编辑</t-link>
                <t-link
                  v-if="canToggle"
                  :theme="buttonTheme(row.status === 'normal' ? 'disable' : 'enable')"
                  hover="color"
                  @click="openColorConfirm(row, row.status === 'normal' ? 'disable' : 'enable')"
                >
                  {{ row.status === 'normal' ? '停用' : '启用' }}
                </t-link>
                <t-link
                  v-if="canDelete"
                  :theme="buttonTheme('delete')"
                  hover="color"
                  :disabled="operations.pending(`delete:${row.id}`)"
                    @click="openColorConfirm(row, 'delete')"
                ><template #prefix-icon>
                  <span class="row-loading-slot">
                    <t-loading v-if="operations.checkingIndicator(`delete:${row.id}`)" size="small" />
                  </span>
                </template>
                  删除
                </t-link>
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
      :header="editingId ? '编辑色系' : '新增色系'"
      :confirm-btn="{ loading: submitColorPending }"
      @confirm="submitColorOnce"
      @cancel="closeColorForm"
      @close="closeColorForm"
    >
      <t-form ref="formRef" :data="formData" :rules="formRules" label-width="100px" colon>
        <t-form-item label="色系名称" name="name">
          <t-input v-model="formData.name" clearable placeholder="请输入色系名称" />
        </t-form-item>
        <t-form-item label="色系分类" name="categoryId">
          <t-select v-model="formData.categoryId" placeholder="请选择色系分类">
            <t-option v-for="item in categories" :key="item.id" :label="item.name" :value="item.id" />
          </t-select>
        </t-form-item>
        <t-form-item label="备注" name="remark">
          <t-textarea v-model="formData.remark" placeholder="请输入备注" :maxlength="100" :autosize="{}" />
        </t-form-item>
      </t-form>
    </AdminDialog>

    <AdminDialog
      v-model:visible="categoryManagementVisible"
      :confirmation="{ kind: 'close', text: '关闭' }"
      confirm-function="close"
      header="色系分类管理"
      dialog-class-name="zdm-admin-responsive-dialog"
      width="980px"
      :cancel-btn="null"
      @confirm="categoryManagementVisible = false"
      @close="categoryManagementVisible = false"
    >
      <div class="table-toolbar">
        <t-button :theme="buttonTheme('create')" @click="openCategoryForm()">
          <template #icon><t-icon name="add" /></template>新增色系分类
        </t-button>
      </div>
      <t-table row-key="id" :data="categories" :loading="categoryList.indicator.value" :columns="categoryColumns" table-layout="fixed">
        <template #operation="{ row }">
          <div class="table-actions">
            <t-link :theme="buttonTheme('edit')" hover="color" @click="openCategoryForm(row)">编辑</t-link>
            <t-link :theme="buttonTheme('delete')" hover="color" :disabled="operations.pending(`category-delete:${row.id}`)"
                    @click="openCategoryDelete(row)"><template #prefix-icon><span class="row-loading-slot"><t-loading v-if="operations.checkingIndicator(`category-delete:${row.id}`)" size="small" /></span></template>删除</t-link>
          </div>
        </template>
      </t-table>
    </AdminDialog>

    <AdminDialog
      v-model:visible="categoryFormVisible"
      :confirmation="formConfirmation(editingCategoryId ? 'edit' : 'create')"
      confirm-function="submit"
      dialog-class-name="zdm-admin-dialog zdm-admin-single-form"
      width="480px"
      :header="editingCategoryId ? '编辑色系分类' : '新增色系分类'"
      :confirm-btn="{ loading: submitCategoryPending }"
      @confirm="submitCategoryOnce"
      @cancel="closeCategoryForm"
      @close="closeCategoryForm"
    >
      <t-form ref="categoryFormRef" :data="categoryForm" :rules="categoryRules" label-width="100px" colon>
        <t-form-item label="分类名称" name="name">
          <t-input v-model="categoryForm.name" clearable placeholder="请输入分类名称" />
        </t-form-item>
        <t-form-item label="备注" name="remark">
          <t-textarea v-model="categoryForm.remark" placeholder="请输入备注" :maxlength="100" :autosize="{}" />
        </t-form-item>
      </t-form>
    </AdminDialog>

    <AdminConfirmDialog
      v-model:visible="colorConfirmVisible"
      :function="buttonFunctionFor('status', colorConfirmType)"
      :action="colorConfirmType === 'delete' ? '删除' : colorConfirmType === 'disable' ? '停用' : '启用'"
      object-type="色系"
      :object-name="colorConfirmRow?.name"
      :loading="operations.pending(`${colorConfirmType}:${colorConfirmRow?.id}`)"
      @confirm="submitColorConfirm"
      @cancel="colorConfirmVisible = false"
      @close="colorConfirmVisible = false"
    />

    <AdminConfirmDialog
      v-model:visible="categoryDeleteVisible"
      function="delete"
      action="删除"
      object-type="色系分类"
      :object-name="categoryDeleteRow?.name"
      :loading="operations.pending(`category-delete:${categoryDeleteRow?.id}`)"
      @confirm="submitCategoryDelete"
      @cancel="categoryDeleteVisible = false"
      @close="categoryDeleteVisible = false"
    >
      已被色系引用的分类不能删除。
    </AdminConfirmDialog>
  </div>
</template>

<script setup lang="ts">
import { useServerFieldValidation } from '@/utils/serverFieldValidation';
import { useContentRequest } from '@/composables/useContentRequest';
import { usePendingAction } from '@/composables/usePendingAction';
import { getSafeErrorMessage } from '@/components/foundation/feedback/adminFeedback';
import { checkSlabColorCategoryDelete } from '@/services/slabColors';
import { checkSlabColorDelete } from '@/services/slabColors';
import { useOperationPreflight, requireCondition } from '@/composables/useOperationPreflight';
import { formConfirmation } from '@/components/foundation/actions/confirmation';
import { buttonTheme, buttonFunctionFor } from '@/components/foundation/actions/buttonFunctions';
import { rejectFormSubmission } from '@/utils/submitValidation';
import AdminListToolbar from '@/components/foundation/AdminListToolbar.vue';
import type { FormInstanceFunctions, FormRule, PrimaryTableCol, TableRowData } from 'tdesign-vue-next';
import { computed, onMounted, reactive, ref } from 'vue';

import AdminSideMenu from '@/components/AdminSideMenu.vue';
import AdminTopNav from '@/components/AdminTopNav.vue';
import { adminFeedback, AdminConfirmDialog, AdminDialog, AdminPagination } from '@/components/foundation';
import { hasPermission } from '@/services/adminPermissions';
import { getLoginUser } from '@/services/auth';
import { sortByCreatedAtDesc } from '@/services/recordSorting';
import {
  createSlabColor,
  createSlabColorCategory,
  deleteSlabColor,
  deleteSlabColorCategory,
  listSlabColorCategories,
  listSlabColors,
  updateSlabColor,
  updateSlabColorCategory,
  updateSlabColorStatus,
  type SlabColorCategoryRecord,
  type SlabColorPayload,
  type SlabColorRecord,
} from '@/services/slabColors';

type ColorStatus = 'normal' | 'disabled';
type ConfirmType = 'enable' | 'disable' | 'delete';
type ColorItem = Omit<SlabColorRecord, 'status' | 'createdAt'> & { status: ColorStatus; createdAt: string };

const operations = useOperationPreflight();
const preparation = useContentRequest();
operations.onInvalidate(preparation.cancel);
const permissionPrefix = 'supply-chain.product-data-center.slab-color';
const loginUser = computed(() => getLoginUser());
const canCreate = computed(() => hasPermission(loginUser.value, `${permissionPrefix}.create`));
const canManageCategories = computed(() => hasPermission(loginUser.value, `${permissionPrefix}.manage-categories`));
const canEdit = computed(() => hasPermission(loginUser.value, `${permissionPrefix}.edit`));
const canToggle = computed(() => hasPermission(loginUser.value, `${permissionPrefix}.toggle-status`));
const canDelete = computed(() => hasPermission(loginUser.value, `${permissionPrefix}.delete`));

const tableData = ref<ColorItem[]>([]);
const categories = ref<SlabColorCategoryRecord[]>([]);
const listRequest = useContentRequest();
const loading = listRequest.pending;
const searchForm = reactive<{ name: string; categoryId: number | ''; status: string }>({
  name: '',
  categoryId: '',
  status: '',
});
const appliedSearchForm = reactive({ ...searchForm });
const pagination = reactive({ current: 1, pageSize: 10 });

const columns = computed<PrimaryTableCol<TableRowData>[]>(() => [
  { colKey: 'index', title: '序号', width: 88, align: 'left' },
  { colKey: 'name', title: '色系名称', minWidth: 180, align: 'left' },
  { colKey: 'categoryName', title: '色系分类', minWidth: 160, align: 'left' },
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
const categoryColumns: PrimaryTableCol<TableRowData>[] = [
  { colKey: 'name', title: '分类名称', minWidth: 180 },
  { colKey: 'createdByName', title: '创建人', width: 140 },
  { colKey: 'createdAt', title: '创建时间', width: 180 },
  { colKey: 'remark', title: '备注', minWidth: 220, ellipsis: true },
  { colKey: 'operation', title: '操作', width: 116, fixed: 'right' },
];

const filteredData = computed(() => {
  const name = appliedSearchForm.name.trim();
  return tableData.value.filter(
    (item) =>
      (!name || item.name.includes(name)) &&
      (!appliedSearchForm.categoryId || item.categoryId === appliedSearchForm.categoryId) &&
      (!appliedSearchForm.status || item.status === appliedSearchForm.status),
  );
});
const pageData = computed(() => {
  const start = (pagination.current - 1) * pagination.pageSize;
  return filteredData.value.slice(start, start + pagination.pageSize);
});

const formatDateTime = (value?: string) => {
  if (!value) return '-';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value.replace(/-/g, '/').replace('T', ' ').slice(0, 16);
  const pad = (num: number) => num.toString().padStart(2, '0');
  return `${date.getFullYear()}/${pad(date.getMonth() + 1)}/${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
};
const toColorItem = (record: SlabColorRecord): ColorItem => ({
  ...record,
  status: record.status === 'disabled' ? 'disabled' : 'normal',
  createdByName: record.createdByName ?? '-',
  createdAt: formatDateTime(record.createdAt),
  remark: record.remark ?? '',
});
const ensureCurrentPage = () => {
  const maxPage = Math.max(Math.ceil(filteredData.value.length / pagination.pageSize), 1);
  if (pagination.current > maxPage) pagination.current = maxPage;
};
const loadColors = async () => {
  const request = listRequest.start();
  try {
    const records = sortByCreatedAtDesc(await listSlabColors()).map(toColorItem);
    if (!request.current()) return;
    tableData.value = records;
    ensureCurrentPage();
  } catch (error) {
    if (!request.current()) return;
    adminFeedback.error(error instanceof Error ? error.message : '色系列表加载失败');
  } finally {
    request.finish();
  }
};
const categoryList = useContentRequest();
const loadCategories = async () => {
  const request = categoryList.start();
  try {
    const result = sortByCreatedAtDesc(await listSlabColorCategories()).map((item) => ({
      ...item,
      createdByName: item.createdByName ?? '-',
      createdAt: formatDateTime(item.createdAt),
    }));
    if (request.current()) categories.value = result;
  } catch (error) {
    if (!request.current()) return;
    adminFeedback.error(error instanceof Error ? error.message : '色系分类加载失败');
  } finally {
    request.finish();
  }
};
const handleSearch = () => {
  Object.assign(appliedSearchForm, searchForm);
  pagination.current = 1;
};
const handleReset = () => {
  Object.assign(searchForm, { name: '', categoryId: '', status: '' });
  pagination.pageSize = 10;
  handleSearch();
};

const formRef = ref<FormInstanceFunctions>();
const formVisible = ref(false);
const editingId = ref<number | null>(null);
const formData = reactive<{ name: string; categoryId: number | null; remark: string }>({
  name: '',
  categoryId: null,
  remark: '',
});
const formRules: Record<string, FormRule[]> = {
  name: [{ required: true, message: '请输入色系名称', type: 'error' }],
  categoryId: [{ required: true, message: '请选择色系分类', type: 'error' }],
  remark: [{ max: 100, message: '备注最多输入100个汉字', type: 'error' }],
};
const openCreate = async () => {
  const request = preparation.start();
  try {
    await loadCategories();
    if (!request.current()) return;
    editingId.value = null;
    Object.assign(formData, { name: '', categoryId: null, remark: '' });
    formVisible.value = true;
  } finally {
    request.finish();
  }
};
const openEdit = async (row: ColorItem) => {
  const request = preparation.start();
  try {
    await loadCategories();
    if (!request.current()) return;
    editingId.value = row.id;
    Object.assign(formData, { name: row.name, categoryId: row.categoryId, remark: row.remark ?? '' });
    formVisible.value = true;
  } finally {
    request.finish();
  }
};
const closeColorForm = () => {
  formVisible.value = false;
  formRef.value?.clearValidate();
};
const beginSubmitColorFeedback = useServerFieldValidation(
  () => formVisible.value, formRef,
  () => ({ name: formData.name, categoryId: formData.categoryId, remark: formData.remark }),
);
const submitColor = async () => {
  if ((await formRef.value?.validate()) !== true || !formData.categoryId) return rejectFormSubmission(formRef.value);
  const payload: SlabColorPayload = {
    categoryId: formData.categoryId,
    name: formData.name.trim(),
    status: 'enabled',
    remark: formData.remark.trim(),
  };
  const reportFieldError = beginSubmitColorFeedback();
  try {
    if (editingId.value) await updateSlabColor(editingId.value, payload);
    else await createSlabColor(payload);
    const target = payload.name;
    closeColorForm();
    await loadColors();
    if (editingId.value) adminFeedback.actionSuccess({ action: '修改', target });
    else adminFeedback.created(target);
  } catch (error) {
    if (await reportFieldError(error)) return;
    adminFeedback.error(error instanceof Error ? error.message : '操作失败');
  }
};

const colorConfirmVisible = ref(false);
const colorConfirmType = ref<ConfirmType>('disable');
const colorConfirmRow = ref<ColorItem | null>(null);
const openColorConfirm = (row: ColorItem, type: ConfirmType) => {
  const key = `${type}:${row.id}`;
  const open = () => {
    colorConfirmRow.value = row;
    colorConfirmType.value = type;
    colorConfirmVisible.value = true;
  };
  if (type === 'delete') {
    return operations.check(key, () => checkSlabColorDelete(row.id).then(requireCondition), open);
  }
  operations.select(key);
  open();
};
const submitColorConfirm = async () => {
  if (!colorConfirmRow.value) return;
  const target = colorConfirmRow.value;
  const action = colorConfirmType.value === 'delete' ? '删除' : colorConfirmType.value === 'enable' ? '启用' : '停用';
  const operationType = colorConfirmType.value;
  await operations.execute(`${operationType}:${target.id}`, async (current) => {
    try {
      if (operationType === 'delete') {
        const deleted = await deleteSlabColor(target.id);
        if (!current()) return;
        if (!deleted) throw new Error('色系未删除，请刷新后重试');
      } else await updateSlabColorStatus(target.id, operationType === 'enable' ? 'enabled' : 'disabled');
      if (!current()) return;
      colorConfirmVisible.value = false;
      await loadColors();
      if (!current()) return;
      if (operationType === 'delete') adminFeedback.deleted(target.name);
      else adminFeedback.actionSuccess({ action, target: target.name });
    } catch (error) {
      if (!current()) return;
      adminFeedback.error(getSafeErrorMessage(error, '操作失败'));
    }
  });
};

const categoryManagementVisible = ref(false);
const openCategoryManagement = async () => {
  const request = preparation.start();
  try {
    await loadCategories();
    if (!request.current()) return;
    categoryManagementVisible.value = true;
  } finally {
    request.finish();
  }
};
const categoryFormRef = ref<FormInstanceFunctions>();
const categoryFormVisible = ref(false);
const editingCategoryId = ref<number | null>(null);
const categoryForm = reactive({ name: '', remark: '' });
const categoryRules: Record<string, FormRule[]> = {
  name: [{ required: true, message: '请输入色系分类名称', type: 'error' }],
  remark: [{ max: 100, message: '备注最多输入100个汉字', type: 'error' }],
};
const openCategoryForm = (row?: SlabColorCategoryRecord) => {
  editingCategoryId.value = row?.id ?? null;
  Object.assign(categoryForm, { name: row?.name ?? '', remark: row?.remark ?? '' });
  categoryFormVisible.value = true;
};
const closeCategoryForm = () => {
  categoryFormVisible.value = false;
  categoryFormRef.value?.clearValidate();
};
const beginSubmitCategoryFeedback = useServerFieldValidation(
  () => categoryFormVisible.value, categoryFormRef,
  () => ({ name: categoryForm.name, remark: categoryForm.remark }),
);
const submitCategory = async () => {
  if ((await categoryFormRef.value?.validate()) !== true) return rejectFormSubmission(categoryFormRef.value);
  const payload = { name: categoryForm.name.trim(), remark: categoryForm.remark.trim() };
  const reportFieldError = beginSubmitCategoryFeedback();
  try {
    if (editingCategoryId.value) await updateSlabColorCategory(editingCategoryId.value, payload);
    else await createSlabColorCategory(payload);
    closeCategoryForm();
    if (editingCategoryId.value) adminFeedback.actionSuccess({ action: '修改', target: payload.name });
    else adminFeedback.created(payload.name);
    void loadCategories();
  } catch (error) {
    if (await reportFieldError(error)) return;
    adminFeedback.error(error instanceof Error ? error.message : '操作失败');
  }
};
const categoryDeleteVisible = ref(false);
const categoryDeleteRow = ref<SlabColorCategoryRecord | null>(null);
const openCategoryDelete = (row: SlabColorCategoryRecord) => {
  const key = `category-delete:${row.id}`;
  return operations.check(key, () => checkSlabColorCategoryDelete(row.id).then(requireCondition), () => {
    categoryDeleteRow.value = row;
    categoryDeleteVisible.value = true;
  });
};
const submitCategoryDelete = async () => {
  if (!categoryDeleteRow.value) return;
  const target = categoryDeleteRow.value;
  await operations.execute(`category-delete:${target.id}`, async (current) => {
    try {
      await deleteSlabColorCategory(target.id);
      if (!current()) return;
      categoryDeleteVisible.value = false;
      adminFeedback.deleted(target.name);
      void loadCategories();
    } catch (error) {
      if (!current()) return;
      adminFeedback.error(getSafeErrorMessage(error, '操作失败'));
    }
  });
};

onMounted(async () => {
  await Promise.all([loadColors(), loadCategories()]);
});

const contentLoading = listRequest.indicator;

const { pending: submitColorPending, run: submitColorOnce } = usePendingAction(submitColor);
const { pending: submitCategoryPending, run: submitCategoryOnce } = usePendingAction(submitCategory);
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
.toolbar-actions,
.table-actions {
  display: flex;
  align-items: center;
  gap: var(--td-comp-margin-s) var(--td-comp-margin-l);
}
.table-toolbar {
  display: flex;
  align-items: center;
  margin-bottom: var(--td-comp-margin-xxl);
}
.table-actions {
  gap: var(--td-comp-margin-m) var(--td-comp-margin-l);
}
</style>
