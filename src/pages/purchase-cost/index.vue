<script setup lang="ts">
import { computed, defineAsyncComponent, ref, reactive, watch, onMounted, onUnmounted } from 'vue';
import { SearchIcon, SaveIcon, Fullscreen1Icon, FullscreenExit1Icon } from 'tdesign-icons-vue-next';
import AdminTopNav from '@/components/AdminTopNav.vue';
import AdminSideMenu from '@/components/AdminSideMenu.vue';
import AdminListLayout from '@/components/foundation/AdminListLayout.vue';
import AdminListToolbar from '@/components/foundation/AdminListToolbar.vue';
import AdminPagination from '@/components/foundation/AdminPagination.vue';
import { buttonTheme } from '@/components/foundation/actions/buttonFunctions';
import { adminFeedback, getSafeErrorMessage } from '@/components/foundation/feedback/adminFeedback';
import { useOperationPreflight } from '@/composables/useOperationPreflight';
import { controlPlaceholder } from '@/utils/controlPlaceholder';
import { getLoginUser } from '@/services/auth';
import { hasPermission } from '@/services/adminPermissions';
import { OperationBlockedError, SessionExpiredError } from '@/services/http';
import { costLinks, type CostKind } from '@/services/purchaseCostPages';
import { listCosts, purchaseCostLogs, saveCosts, type CostEdit } from '@/services/purchaseCosts';
import { toRows, writeCost, type Item } from './costRows';
import CostBoard from './CostBoard.vue';
import '@/pages/finished-stock/pricing/sheet.css';
import './layout.css';

const PricingLogs = defineAsyncComponent(() => import('@/components/pricing-logs/PricingLogs.vue'));
const CostProductDetail = defineAsyncComponent(() => import('./CostProductDetail.vue'));
const detail = ref<Item>();
const logPanel = ref<{ drawer: boolean }>();
const props = defineProps<{ kind: CostKind; permissionPrefix: string }>();
const title = computed(() => costLinks.find(link => link.kind === props.kind)?.label);
const canView = computed(() => hasPermission(getLoginUser(), props.permissionPrefix + '.view'));
const canSave = computed(() => canView.value && hasPermission(getLoginUser(), props.permissionPrefix + '.save'));
const canViewLogs = computed(() => canView.value && hasPermission(getLoginUser(), props.permissionPrefix + '.operation-log.view'));
const logApi = computed(() => purchaseCostLogs(props.kind));
const slab = computed(() => props.kind === 'slab');
const scope = computed(() => slab.value ? '大板名称/商品ID/大板编号/荒料编号' : '商品名称/商品ID/规格ID');
const unit = computed(() => slab.value ? '大板' : '规格');
const screen = ref(false);
const page = ref(1), size = ref(10);
const filter = ref('all'), term = ref('');
const rows = ref<Item[]>([]);
const total = ref(0), missing = ref(0);
const drafts = reactive<Record<CostKind, Map<number, CostEdit>>>({
  finished: new Map(), accessory: new Map(), slab: new Map(),
});
const changes = computed(() => drafts[props.kind]);
const operations = useOperationPreflight();
const saving = computed(() => operations.pending('save'));
const loading = ref(false);
const error = ref('');
const empty = computed(() => loading.value ? '加载中…' : error.value || '没有符合条件的' + unit.value);
const refresh = ref(0);

watch(getLoginUser, () => {
  for (const draft of Object.values(drafts)) draft.clear();
  rows.value = [];
  total.value = missing.value = 0;
}, { flush: 'sync' });
watch([() => props.kind, getLoginUser], () => {
  detail.value = undefined;
  term.value = ''; filter.value = 'all'; page.value = 1;
});
watch([term, filter], () => { page.value = 1; });

watch([() => props.kind, getLoginUser, page, size, filter, term, refresh], (values, prior, cleanup) => {
  rows.value = [];
  error.value = '';
  loading.value = canView.value;
  if (!canView.value) return;
  const controller = new AbortController();
  const { signal } = controller;
  const timer = window.setTimeout(async () => {
    try {
      const data = await listCosts(props.kind, term.value, filter.value === 'missing', page.value, size.value, signal);
      if (signal.aborted) return;
      total.value = data.total;
      missing.value = data.missing;
      page.value = data.page;
      rows.value = toRows(data, slab.value, changes.value);
    } catch (cause) {
      if (signal.aborted || cause instanceof SessionExpiredError) return;
      total.value = missing.value = 0;
      error.value = getSafeErrorMessage(cause, '成本价加载失败，请刷新后重试');
    } finally {
      if (!signal.aborted) loading.value = false;
    }
  }, prior?.[5] !== values[5] && term.value ? 180 : 0);
  cleanup(() => { clearTimeout(timer); controller.abort(); });
}, { immediate: true });

function fill(item: Item, value: string) {
  if (canSave.value && !saving.value && !loading.value) writeCost(item, value, changes.value);
}

function save() {
  if (!canSave.value || !changes.value.size || loading.value || saving.value) return;
  const kind = props.kind;
  const draft = changes.value;
  const edits = [...draft.values()];
  return operations.execute('save', async current => {
    try {
      const count = await saveCosts(kind, edits);
      for (const edit of edits) {
        if (draft.get(edit.id) === edit) draft.delete(edit.id);
      }
      if (!current()) return;
      adminFeedback.success('已保存 ' + count + ' 项成本价');
      refresh.value++;
    } catch (cause) {
      if (!current() || cause instanceof SessionExpiredError) return;
      const message = getSafeErrorMessage(cause, '成本价保存失败，请稍后重试');
      if (cause instanceof OperationBlockedError) adminFeedback.warning(message);
      else adminFeedback.error(message);
    }
  });
}

function keys(event: KeyboardEvent) {
  if (event.key === 'Escape' && !logPanel.value?.drawer && !detail.value) screen.value = false;
}
onMounted(() => window.addEventListener('keydown', keys, true));
onUnmounted(() => window.removeEventListener('keydown', keys, true));
</script>
<template>
  <div class="admin-layout">
    <AdminTopNav />
    <div class="admin-shell">
      <AdminSideMenu />
      <main class="page zdm-admin-responsive-page">
        <div v-if="canView" class="sheet-board cost-board" data-look="07" :class="{ expanded: screen }" :aria-label="title">
          <AdminListLayout>
            <template #toolbar>
              <AdminListToolbar has-actions has-auxiliary>
                <div class="cost-search">
                  <t-input v-model="term" :placeholder="controlPlaceholder(scope, 'input')" :data-query-search-scope="scope"
                    :aria-label="'搜索' + scope" clearable>
                    <template #prefixIcon><SearchIcon /></template>
                  </t-input>
                </div>
                <t-radio-group v-model="filter" variant="default-filled" aria-label="成本价填写情况">
                  <t-radio-button value="all">全部{{ unit }} {{ total }}</t-radio-button>
                  <t-radio-button value="missing">未填写 {{ missing }}</t-radio-button>
                </t-radio-group>
                <template #auxiliary>
                  <span key="pending-count" class="dirty-text" aria-live="polite">{{ changes.size ? changes.size + ' 项未保存' : '' }}</span>
                  <t-button v-if="canSave" key="save" aria-label="保存" :theme="buttonTheme('save')" @click="save" :disabled="!changes.size || loading || saving" :loading="operations.indicator('save')">
                    <template #icon><SaveIcon /></template>保存
                  </t-button>
                  <PricingLogs v-if="canViewLogs && title" :key="kind" ref="logPanel" :title="title"
                    :slab="slab" :api="logApi" cost />
                  <t-button key="fullscreen" shape="square" variant="text" :theme="buttonTheme(screen ? 'exit-fullscreen':'fullscreen')"
                    :title="screen ? '退出全屏':'全屏显示'" :aria-label="screen ? '退出全屏':'全屏显示'" @click="screen = !screen">
                    <FullscreenExit1Icon v-if="screen" /><Fullscreen1Icon v-else />
                  </t-button>
                </template>
              </AdminListToolbar>
            </template>
            <template #table>
              <CostBoard :key="kind" :rows="rows" :slab="slab" :empty="empty"
                :readonly="!canSave || saving || loading" @write="fill" @detail="detail = $event" />
            </template>
            <template #pagination>
              <AdminPagination v-model:current="page" v-model:page-size="size" :total="filter === 'all' ? total : missing" />
            </template>
          </AdminListLayout>
        </div>
      </main>
    </div>
  </div>
  <CostProductDetail v-if="canView" :key="kind" :kind="kind" :item="detail"
    @close="detail = undefined" />
</template>
