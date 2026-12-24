<template>
  <div class="admin-layout">
    <AdminTopNav />
    <div class="admin-shell">
      <AdminSideMenu />
      <main class="page">
        <AdminListPage
          v-if="can('view')"
          v-model:filter-values="filters"
          :filters="fields"
          filter-layout="adaptive-grid"
          :actions="can('create') ? [{ id: 'create', label: '新增', icon: 'add', function: 'create' }] : []"
          :table-props="{
            rowKey: 'id',
            data: filtered,
            columns,
            loading: content.pending.value,
            hover: true,
            tableLayout: 'fixed',
            pagination,
          }"
          @search="search"
          @reset="reset"
          @page-change="changePage"
          @action="openEditor()"
        >
          <template #manager="{ row }">{{ row.manager || '-' }}</template>
          <template #contactPhone="{ row }">{{ row.contactPhone || '-' }}</template>
          <template #createdByName="{ row }">{{ row.createdByName || '-' }}</template>
          <template #createdAt="{ row }">{{ formatStoreRuleDateTime(row.createdAt) }}</template>
          <template #status="{ row }">
            <t-tag :theme="row.status === 'enabled' ? 'success' : 'danger'" variant="light">
              {{ row.status === 'enabled' ? '启用' : '停用' }}
            </t-tag>
          </template>
          <template #operation="{ row }">
            <t-space size="medium">
              <t-link v-if="can('edit')" hover="color" :theme="buttonTheme('edit')" @click="openEditor(row)">
                编辑
              </t-link>
              <t-link
                v-if="can('toggle-status')"
                hover="color"
                :theme="buttonTheme(row.status === 'enabled' ? 'disable' : 'enable')"
                :disabled="operations.pending('status:' + row.id)"
                @click="checkStatus(row)"
              >
                <template #prefix-icon>
                  <t-loading v-if="operations.checkingIndicator('status:' + row.id)" size="small" />
                </template>
                {{ row.status === 'enabled' ? '停用' : '启用' }}
              </t-link>
              <t-link
                v-if="can('delete')"
                hover="color"
                :theme="buttonTheme('delete')"
                :disabled="operations.pending('delete:' + row.id)"
                @click="checkDelete(row)"
              >
                <template #prefix-icon>
                  <t-loading v-if="operations.checkingIndicator('delete:' + row.id)" size="small" />
                </template>
                删除
              </t-link>
            </t-space>
          </template>
        </AdminListPage>
      </main>
    </div>
    <AdminFormDialog
      ref="editor"
      :visible="visible"
      :header="editingId ? '编辑仓库' : '新增仓库'"
      :confirmation="formConfirmation(editingId ? 'edit' : 'create')"
      confirm-function="submit"
      :data="draft"
      :confirm-btn="{ loading: saving }"
      :cancel-btn="{ disabled: saving }"
      :close-on-overlay-click="!saving"
      :close-on-esc-keydown="!saving"
      @update:visible="closeEditor"
      @confirm="save"
    >
      <t-form-item label="仓库名称" name="name" required-mark v-bind="feedback.field('name', draft.name)">
        <t-input v-model="draft.name" clearable :maxlength="80" placeholder="请输入仓库名称" />
      </t-form-item>
      <t-form-item label="仓库编号" name="code" required-mark v-bind="feedback.field('code', draft.code)">
        <t-input v-model="draft.code" clearable :maxlength="40" placeholder="请输入仓库编号" />
      </t-form-item>
      <t-form-item label="省市区" name="regionCode" required-mark v-bind="feedback.field('regionCode', draft.regionCode)">
        <t-cascader
          v-model="draft.regionCode"
          :options="chinaRegionOptions"
          :keys="chinaRegionKeys"
          clearable
          filterable
          placeholder="请选择省市区"
        />
      </t-form-item>
      <t-form-item
        label="详细地址"
        name="detailAddress"
        required-mark
        v-bind="feedback.field('detailAddress', draft.detailAddress)"
      >
        <t-input v-model="draft.detailAddress" clearable :maxlength="200" placeholder="请输入详细地址" />
      </t-form-item>
      <t-form-item label="仓库负责人" name="manager" required-mark v-bind="feedback.field('manager', draft.manager)">
        <t-input v-model="draft.manager" clearable :maxlength="80" placeholder="请输入仓库负责人" />
      </t-form-item>
      <t-form-item label="联系电话" name="contactPhone" required-mark v-bind="feedback.field('contactPhone', draft.contactPhone)">
        <t-input v-model="draft.contactPhone" type="tel" clearable :maxlength="40" placeholder="请输入联系电话" />
      </t-form-item>
      <t-form-item label="备注" name="remark" v-bind="feedback.field('remark', draft.remark)">
        <t-textarea v-model="draft.remark" :maxlength="200" :autosize="{}" placeholder="请输入备注" />
      </t-form-item>
    </AdminFormDialog>
    <AdminConfirmDialog
      v-if="target"
      :visible="true"
      :action="target.status === 'enabled' ? '停用' : '启用'"
      :function="target.status === 'enabled' ? 'disable' : 'enable'"
      object-type="仓库"
      :object-name="target.name + '（' + target.code + '）'"
      :loading="saving"
      @update:visible="closeStatus"
      @confirm="confirmStatus"
    />
    <AdminConfirmDialog
      v-if="deleting"
      :visible="true"
      action="删除"
      function="delete"
      object-type="仓库"
      :object-name="deleting.name + '（' + deleting.code + '）'"
      :loading="saving"
      :close-on-overlay-click="!saving"
      :close-on-esc-keydown="!saving"
      @update:visible="closeDelete"
      @confirm="confirmDelete"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { PageInfo, PrimaryTableCol } from 'tdesign-vue-next';
import AdminTopNav from '@/components/AdminTopNav.vue';
import AdminSideMenu from '@/components/AdminSideMenu.vue';
import {
  AdminConfirmDialog,
  AdminFormDialog,
  AdminListPage,
  adminFeedback,
  getSafeErrorMessage,
  listRowNumberColumn,
  type FilterValues,
  type ListFilter,
} from '@/components/foundation';
import { buttonTheme } from '@/components/foundation/actions/buttonFunctions';
import { formConfirmation } from '@/components/foundation/actions/confirmation';
import { useContentRequest } from '@/composables/useContentRequest';
import { useOperationPreflight } from '@/composables/useOperationPreflight';
import { hasPermission } from '@/services/adminPermissions';
import { getLoginUser } from '@/services/auth';
import {
  changeWarehouseStatus,
  checkWarehouseDelete,
  checkWarehouseProfile,
  checkWarehouseStatus,
  deleteWarehouse,
  listWarehouses,
  saveWarehouse,
  type Warehouse,
  type WarehouseProfile,
} from '@/services/warehouses';
import { chinaRegionKeys, chinaRegionOptions, getChinaRegionLabel } from '@/utils/chinaRegions';
import { formatStoreRuleDateTime } from '@/utils/formatStoreRuleDateTime';
import { useFormFeedback } from '@/utils/formValidation';
import { useServerFields } from '@/utils/serverFieldValidation';
import { rejectFormSubmission } from '@/utils/submitValidation';

const can = (action: string) => hasPermission(getLoginUser(), 'supply-chain.warehouse-management.' + action);
const fields: ListFilter[] = [
  { key: 'keyword', label: '仓库', searchScope: '仓库名称/编号' },
  { key: 'manager', label: '仓库负责人' },
  { key: 'contactPhone', label: '联系电话' },
  {
    key: 'status', label: '启用状态', kind: 'select',
    options: [{ label: '启用', value: 'enabled' }, { label: '停用', value: 'disabled' }],
  },
];
const columns = computed<PrimaryTableCol[]>(() => {
  const result: PrimaryTableCol[] = [
    listRowNumberColumn(),
    { colKey: 'code', title: '仓库编号', width: 140, ellipsis: true },
    { colKey: 'name', title: '仓库名称', width: 170, ellipsis: true },
    { colKey: 'address', title: '仓库地址', minWidth: 220, ellipsis: { placement: 'bottom' } },
    { colKey: 'manager', title: '仓库负责人', width: 125, ellipsis: true },
    { colKey: 'contactPhone', title: '联系电话', width: 145, ellipsis: true },
    { colKey: 'status', title: '启用状态', width: 100 },
    { colKey: 'createdByName', title: '创建人', width: 110, ellipsis: true },
    { colKey: 'createdAt', title: '创建时间', width: 175 },
  ];
  const actions = ['edit', 'toggle-status', 'delete'].filter(can);
  if (actions.length) {
    result.push({ colKey: 'operation', title: '操作', width: 45 + 40 * actions.length, fixed: 'right' });
  }
  return result;
});
const content = useContentRequest();
const operations = useOperationPreflight();
const rows = ref<Warehouse[]>([]);
const filters = ref<FilterValues>({});
const applied = ref<FilterValues>({});
const page = ref(1);
const pageSize = ref(10);
const filtered = computed(() => {
  const text = (key: string) => String(applied.value[key] ?? '').trim().toLowerCase();
  const keyword = text('keyword');
  const manager = text('manager');
  const phone = text('contactPhone');
  return rows.value.filter(row =>
    (row.name.toLowerCase().includes(keyword) || row.code.toLowerCase().includes(keyword)) &&
    row.manager.toLowerCase().includes(manager) && row.contactPhone.includes(phone) &&
    (!applied.value.status || row.status === applied.value.status),
  );
});
const pagination = computed(() => ({
  current: page.value,
  pageSize: pageSize.value,
  pageSizeOptions: [10, 20, 50],
  total: filtered.value.length,
}));
watch(() => filtered.value.length, total => {
  page.value = Math.min(page.value, Math.max(1, Math.ceil(total / pageSize.value)));
});
function changePage(info: PageInfo) {
  operations.select('page');
  page.value = info.current;
  pageSize.value = info.pageSize;
}

async function reload() {
  const request = content.start();
  try {
    const data = await listWarehouses();
    if (request.current()) rows.value = data;
  } catch (error) {
    if (request.current()) adminFeedback.error(getSafeErrorMessage(error, '仓库列表加载失败'));
  } finally {
    request.finish();
  }
}
function search() {
  operations.select('search');
  applied.value = { ...filters.value };
  page.value = 1;
  return reload();
}
function reset() {
  filters.value = {};
  return search();
}

const editor = ref<InstanceType<typeof AdminFormDialog>>();
const visible = ref(false);
const editingId = ref<number>();
const saving = ref(false);
const profile = (row?: Warehouse): WarehouseProfile => ({
  name: row?.name ?? '', code: row?.code ?? '',
  regionCode: row?.regionCode ?? '', detailAddress: row?.detailAddress ?? row?.address ?? '',
  manager: row?.manager ?? '', contactPhone: row?.contactPhone ?? '', remark: row?.remark ?? '',
});
const draft = ref(profile());
const feedback = useFormFeedback(visible);
const beginFeedback = useServerFields(
  () => visible.value, editor, () => ({ ...draft.value }),
  (key, message) => feedback.reject(key, draft.value[key as keyof WarehouseProfile], message),
  undefined, feedback.clearField,
);
function openEditor(row?: Warehouse) {
  operations.select('editor');
  editingId.value = row?.id;
  draft.value = profile(row);
  visible.value = true;
}
function closeEditor(value: boolean) {
  if (!value && !saving.value) visible.value = false;
}
function missingFields(submitted: WarehouseProfile) {
  const missing = new Map<keyof WarehouseProfile, string>();
  if (!getChinaRegionLabel(submitted.regionCode)) missing.set('regionCode', '请选择省市区');
  const required = {
    name: '仓库名称',
    code: '仓库编号',
    detailAddress: '详细地址',
    manager: '仓库负责人',
    contactPhone: '联系电话',
  } as const;
  for (const key of Object.keys(required) as (keyof typeof required)[]) {
    if (!submitted[key].trim()) missing.set(key, '请输入' + required[key]);
  }
  return missing;
}
async function save() {
  if (saving.value) return;
  feedback.clear();
  const submitted = { ...draft.value };
  const missing = missingFields(submitted);
  const report = beginFeedback();
  const current = operations.capture();
  const id = editingId.value;
  function showMissing() {
    for (const [key, message] of missing) {
      if (draft.value[key] === submitted[key]) feedback.reject(key, submitted[key], message);
    }
  }
  saving.value = true;
  try {
    if (missing.size) {
      // Check entered identifiers without sending an incomplete form to a write endpoint.
      if (submitted.name.trim() || submitted.code.trim()) await checkWarehouseProfile(submitted, id);
      if (!current()) return;
      showMissing();
      return rejectFormSubmission(editor.value);
    }
    const result = await saveWarehouse(submitted, id);
    if (!current()) return;
    visible.value = false;
    adminFeedback.actionSuccess({ action: id ? '编辑' : '新增', target: result.name });
    if (!id) page.value = 1;
    await reload();
  } catch (error) {
    if (!current()) return;
    showMissing();
    if (!(await report(error))) {
      adminFeedback.error(getSafeErrorMessage(error, missing.size ? '仓库校验失败' : '保存仓库失败'));
    }
  } finally {
    saving.value = false;
  }
}

const target = ref<Warehouse>();
function checkStatus(row: Warehouse) {
  return operations.check('status:' + row.id, () => checkWarehouseStatus(row.id), (fresh) => {
    if (fresh.status !== row.status) {
      adminFeedback.warning('仓库状态已变化，请重新操作');
      return reload();
    }
    target.value = fresh;
  });
}
function closeStatus(value: boolean) {
  if (!value && !saving.value) target.value = undefined;
}
async function confirmStatus() {
  const row = target.value;
  if (!row || saving.value) return;
  await operations.execute('status:' + row.id, async (current) => {
    saving.value = true;
    try {
      const status = row.status === 'enabled' ? 'disabled' : 'enabled';
      await changeWarehouseStatus(row.id, status);
      if (!current()) return;
      target.value = undefined;
      adminFeedback.actionSuccess({ action: status === 'enabled' ? '启用' : '停用', target: row.name });
      await reload();
    } catch (error) {
      if (current()) adminFeedback.error(getSafeErrorMessage(error, '更新仓库状态失败'));
    } finally {
      saving.value = false;
    }
  });
}

const deleting = ref<Warehouse>();
function checkDelete(row: Warehouse) {
  return operations.check('delete:' + row.id, () => checkWarehouseDelete(row.id), (fresh) => {
    if (fresh?.id !== row.id || fresh.name !== row.name || fresh.code !== row.code) {
      adminFeedback.warning('仓库资料已变化，请重新操作');
      return reload();
    }
    deleting.value = fresh;
  });
}
function closeDelete(value: boolean) {
  if (!value && !saving.value) deleting.value = undefined;
}
async function confirmDelete() {
  const row = deleting.value;
  if (!row || saving.value) return;
  await operations.execute('delete:' + row.id, async (current) => {
    saving.value = true;
    try {
      const removed = await deleteWarehouse(row.id);
      if (!current()) return;
      if (removed !== true) {
        adminFeedback.error('删除仓库失败');
        return;
      }
      deleting.value = undefined;
      adminFeedback.deleted(row.name);
      await reload();
    } catch (error) {
      if (current()) adminFeedback.actionError({ action: '删除', target: row.name, error });
    } finally {
      saving.value = false;
    }
  });
}

watch(getLoginUser, () => {
  content.cancel();
  rows.value = [];
  visible.value = false;
  target.value = undefined;
  deleting.value = undefined;
  if (can('view')) void reset();
}, { immediate: true });
</script>
