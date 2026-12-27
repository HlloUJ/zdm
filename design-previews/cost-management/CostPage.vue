<script setup lang="ts">
import { computed, ref, reactive, watch, onMounted, onUnmounted } from 'vue';
import { SearchIcon, SaveIcon, Fullscreen1Icon, FullscreenExit1Icon, JumpIcon } from 'tdesign-icons-vue-next';
import { MessagePlugin } from 'tdesign-vue-next';
import AdminTopNav from './AdminTopNav.vue';
import AdminSideMenu from './AdminSideMenu.vue';
import AdminListLayout from '@/components/foundation/AdminListLayout.vue';
import AdminListToolbar from '@/components/foundation/AdminListToolbar.vue';
import AdminPagination from '@/components/foundation/AdminPagination.vue';
import { buttonTheme } from '@/components/foundation/actions/buttonFunctions';
import CostBoard from './CostBoard.vue';
import { kinds, plans, samples, type Item, type Kind } from './sample';

const params = new URLSearchParams(location.search);
const raw = params.has('raw');
const pick = params.get('kind') as Kind;
const kind = ref<Kind>(Object.hasOwn(kinds, pick) ? pick : 'finished');
const plan = ref([1,2,3,4,5].find(n => n === Number(params.get('plan'))) ?? 1);
const all = reactive({ finished: samples('finished'), accessory: samples('accessory'), slab: samples('slab') });
const data = computed(() => all[kind.value]);
const slab = computed(() => kind.value === 'slab');
const scope = computed(() => slab.value ? '大板名称/商品ID/大板编号/荒料编号' : '商品名称/商品ID/规格ID');
const unit = computed(() => slab.value ? '大板' : '规格');
const screen = ref(false);
const page = ref(1), size = ref(20);
const filter = ref('all'), term = ref('');
const hits = computed(() => {
  const q = term.value.trim().toLowerCase();
  return data.value.filter(x => [x.name,x.productId,x.code,x.group].some(s => s.toLowerCase().includes(q)));
});
const pending = computed(() => hits.value.filter(x => x.saved === ''));
const filtered = computed(() => filter.value === 'all' ? hits.value : pending.value);
const shown = computed(() => filtered.value.slice((page.value - 1) * size.value, page.value * size.value));
const changes = computed(() => data.value.filter(x => x.saved !== x.value));
function fill(item: Item, value: string) { item.value = value; }
function save() {
  const n = changes.value.length;
  if (!n) return;
  const time = new Date();
  const pad = (part: number) => String(part).padStart(2, '0');
  for (const x of changes.value) {
    x.saved = x.value;
    x.actor = '赵云';
    x.time = [time.getFullYear(),pad(time.getMonth()+1),pad(time.getDate())].join('-')
      + ' ' + pad(time.getHours()) + ':' + pad(time.getMinutes());
  }
  page.value = Math.min(page.value, Math.max(1, Math.ceil(filtered.value.length / size.value)));
  MessagePlugin.success('已模拟保存 ' + n + ' 项成本价');
}
function select(next: Kind) {
  if (next === kind.value) return;
  term.value = ''; filter.value = 'all'; page.value = 1; kind.value = next;
}
function keys(event: KeyboardEvent) {
  if (event.key === 'Escape') screen.value = false;
  if (event.target instanceof Element && event.target.closest('input,textarea,[contenteditable],button,select,[role=radio]')) return;
  if (screen.value || event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    event.preventDefault();
    plan.value = (plan.value + (event.key === 'ArrowRight' ? 0 : 3)) % 5 + 1;
  }
}
watch([filter,term], () => page.value = 1);
watch([kind,plan], () => { document.title = kinds[kind.value] + '成本价管理 · 0' + plan.value + ' ' + plans[plan.value - 1]; }, { immediate:true });
onMounted(() => window.addEventListener('keydown', keys));
onUnmounted(() => window.removeEventListener('keydown', keys));
</script>
<template>
  <nav v-if="!raw" class="review-switch" aria-label="设计方案">
    <span class="review-lead">设计预览</span>
    <t-radio-group v-model="plan" variant="default-filled" aria-label="切换设计稿">
      <t-radio-button v-for="(name,i) in plans" :key="name" :value="i+1">0{{ i+1 }} {{ name }}</t-radio-button>
    </t-radio-group>
    <span class="review-note">模拟数据 · 刷新后重置</span>
    <a :href="'?raw&amp;plan=' + plan + '&amp;kind=' + kind" target="_blank" rel="noopener">单独查看 <JumpIcon /></a>
  </nav>
  <div class="admin-layout" :class="{ 'reviewing': !raw }">
    <AdminTopNav inert />
    <div class="admin-shell">
      <AdminSideMenu :kind="kind" @select="select" />
      <main class="page zdm-admin-responsive-page">
        <div class="sheet-board cost-board" data-look="07" :class="{ expanded: screen }" :aria-label="kinds[kind] + '成本价管理'">
          <AdminListLayout>
            <template #toolbar>
              <AdminListToolbar has-actions has-auxiliary>
                <div class="cost-search">
                  <t-input v-model="term" :placeholder="'请输入' + scope" :data-query-search-scope="scope"
                    :aria-label="'搜索' + scope" clearable>
                    <template #prefixIcon><SearchIcon /></template>
                  </t-input>
                </div>
                <t-radio-group v-model="filter" variant="default-filled" aria-label="成本价填写情况">
                  <t-radio-button value="all">全部{{ unit }} {{ hits.length }}</t-radio-button>
                  <t-radio-button value="missing">未填写 {{ pending.length }}</t-radio-button>
                </t-radio-group>
                <template #auxiliary>
                  <span key="pending-count" class="dirty-text" aria-live="polite">{{ changes.length ? changes.length + ' 项未保存' : '' }}</span>
                  <t-button key="save" aria-label="保存" :theme="buttonTheme('save')" @click="save" :disabled="!changes.length">
                    <template #icon><SaveIcon /></template>保存
                  </t-button>
                  <t-button key="fullscreen" shape="square" variant="text" :theme="buttonTheme(screen ? 'exit-fullscreen':'fullscreen')"
                    :title="screen ? '退出全屏':'全屏显示'" :aria-label="screen ? '退出全屏':'全屏显示'" @click="screen = !screen">
                    <FullscreenExit1Icon v-if="screen" /><Fullscreen1Icon v-else />
                  </t-button>
                </template>
              </AdminListToolbar>
            </template>
            <template #table>
              <CostBoard :key="kind" :rows="shown" :plan="plan" :slab="slab" @write="fill" />
            </template>
            <template #pagination>
              <AdminPagination v-model:current="page" v-model:page-size="size" :total="filtered.length" />
            </template>
          </AdminListLayout>
        </div>
      </main>
    </div>
  </div>
</template>
