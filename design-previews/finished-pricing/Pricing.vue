<script setup lang="ts">
import { ref, computed } from 'vue';
import { EditIcon, CheckIcon, RollbackIcon, ChevronRightIcon } from 'tdesign-icons-vue-next';
import { MessagePlugin } from 'tdesign-vue-next';
import AdminSectionCard from '@/components/foundation/AdminSectionCard.vue';
import AdminMediaPreviewDialog from '@/components/foundation/AdminMediaPreviewDialog.vue';
import { formConfirmationText } from '@/components/foundation/actions/confirmation';
import { buttonTheme } from '@/components/foundation/actions/buttonFunctions';
import { product, makeRows, styles, unfilled, type Spec } from './fixtures';
import Matrix from './Matrix.vue';
import Photo from './Photo.vue';
import StyleView from './StyleView.vue';
import OneView from './OneView.vue';
import TierView from './TierView.vue';
import Batch from './Batch.vue';

const props = defineProps<{ version: number }>();
const initial = makeRows();
const backup = ref(initial);
const records = ref(makeRows());
const filter = ref(props.version === 5 ? 'pending' : 'all');
const showRate = ref(window.innerWidth >= 1460 || props.version === 4);
const compare = ref(true);
const detailOpen = ref(false);
const batchOpen = ref(false);
const picture = ref<Spec['style']>();
const title = ['销售规格', '按款式定价', '销售规格', '按价格类型定价', '待定价规格'];
const matrix = computed(() => props.version === 1 || props.version === 5);
const comparing = computed(() => props.version === 5 && filter.value === 'pending' && compare.value);
const pending = computed(() => records.value.filter(r => r.pending).length);
const missingCount = computed(() => records.value.reduce((n,r) =>
  n + Object.values(r.prices).filter(p => !p.amount).length, 0));
const changed = computed(() => records.value.filter((r, i) =>
  JSON.stringify(r.prices) !== JSON.stringify(backup.value[i].prices)));
const stock = records.value.reduce((total, r) => total + r.quantity, 0);
const filtered = computed(() => records.value.filter(r =>
  filter.value === 'all' || (filter.value === 'pending' ? r.pending : !r.pending)));
function enlarge(item: Spec['style']) { picture.value = item; }
function cancel() {
  records.value = JSON.parse(JSON.stringify(backup.value));
  MessagePlugin.info('已恢复本次预览保存前的价格');
}
function save() {
  if (records.value.some(unfilled)) {
    MessagePlugin.warning('仍有 ' + records.value.filter(unfilled).length + ' 个规格缺少价格，本次仅演示填写效果');
    return;
  }
  records.value.forEach(r => r.pending = false);
  backup.value = JSON.parse(JSON.stringify(records.value));
  filter.value = 'all';
  MessagePlugin.success('已在预览中保存，刷新后恢复样例');
}
const back = () => MessagePlugin.info('本次只预览商品定价页，未连接商品列表');
</script>

<template>
  <div class="pricing" :data-design="version">
    <AdminSectionCard class="summary-card">
      <div class="product-row">
        <Photo class="hero-photo" :item="styles[0]" @zoom="enlarge" />
        <div class="identity">
          <div class="name-row">
            <h1>商品定价</h1>
            <span class="divider"></span>
            <strong>{{ product.name }}</strong>
            <span class="id">ID {{ product.id }}</span>
          </div>
          <div class="metadata">
            <span>{{ product.category }}</span>
            <span>{{ product.material }}</span>
            <span>厚度 {{ product.thickness }}</span>
            <span>{{ product.finish }}</span>
          </div>
        </div>
        <div class="product-actions">
          <t-link theme="primary" @click="detailOpen = true">查看商品详情<template #suffixIcon><ChevronRightIcon /></template></t-link>
          <t-button :theme="buttonTheme('back')" variant="base" @click="back">
            <template #icon><RollbackIcon /></template>返回列表
          </t-button>
        </div>
      </div>
    </AdminSectionCard>

    <AdminSectionCard class="price-body">
      <div class="workbar">
        <div class="caption">
          <h2>{{ version === 5 && filter !== 'pending' ? '销售规格' : title[version-1] }}</h2>
          <t-radio-group v-if="matrix || version === 3" v-model="filter" variant="default-filled" aria-label="按定价状态筛选">
            <t-radio-button value="all">全部 {{ records.length }}</t-radio-button>
            <t-radio-button value="pending">待定价 {{ pending }}</t-radio-button>
            <t-radio-button value="done">已定价 {{ records.length - pending }}</t-radio-button>
          </t-radio-group>
          <span v-else>共 {{ records.length }} 个规格，已定价 {{ records.length-pending }} 个，待定价 {{ pending }} 个</span>
        </div>
        <div class="tools">
          <span v-if="comparing && missingCount" class="missing">还需填写 {{ missingCount }} 项价格</span>
          <label v-if="version === 5 && filter === 'pending'" class="switcher">
            对照已定价规格<t-switch v-model="compare" aria-label="对照已定价规格" />
          </label>
          <label v-else-if="matrix || version === 4" class="switcher">
            显示系数<t-switch v-model="showRate" aria-label="显示系数" />
          </label>
          <t-button variant="outline" :theme="buttonTheme('batch-fill')" @click="batchOpen = true">
            <template #icon><EditIcon /></template>批量填写
          </t-button>
        </div>
      </div>
      <Matrix v-if="matrix" :rows="filtered" :all="records" :coefficient="showRate" :compare="comparing" @zoom="enlarge" />
      <StyleView v-else-if="version === 2" :rows="records" @zoom="enlarge" />
      <OneView v-else-if="version === 3" :rows="filtered" @zoom="enlarge" />
      <TierView v-else :rows="records" :coefficient="showRate" @zoom="enlarge" />
      <div class="legend">
        <span v-if="comparing" class="reference">下方灰字为同款相近尺寸的已定价数据</span>
        <span v-else>总库存 {{ stock }} 件</span>
        <div class="legend-group">
          <span>价格单位　元</span>
          <span><t-tag size="small" variant="light" theme="primary">跟</t-tag>跟随配置</span>
          <span><t-tag size="small" variant="light" theme="warning">手</t-tag>手工价格</span>
        </div>
      </div>
    </AdminSectionCard>
    <AdminSectionCard class="savebar">
      <t-button :theme="buttonTheme('submit')" @click="save">
        <template #icon><CheckIcon /></template>{{ formConfirmationText('edit') }}
      </t-button>
      <t-button :theme="buttonTheme('cancel')" variant="base" @click="cancel">取消</t-button>
      <span v-if="changed.length" class="dirty" aria-live="polite">已修改 {{ changed.length }} 个规格</span>
      <span class="progress-text">已定价 <strong>{{ records.length-pending }}</strong> / {{ records.length }} 个规格</span>
      <div class="progress"><t-progress :percentage="(records.length - pending) / records.length * 100" :label="false" :stroke-width="6" /></div>
    </AdminSectionCard>

    <t-drawer v-model:visible="detailOpen" header="商品详情" :footer="false" size="min(740px, 100%)" placement="right" lazy>
      <div class="detail-stack">
        <h2>{{ product.name }}</h2>
        <div class="detail-photos">
          <Photo v-for="item in styles" :key="item.id" :item="item" @zoom="enlarge" />
        </div>
        <t-descriptions :column="2" bordered>
          <t-descriptions-item label="ID">{{ product.id }}</t-descriptions-item>
          <t-descriptions-item label="商品分类">{{ product.category }}</t-descriptions-item>
          <t-descriptions-item label="材质">{{ product.material }}</t-descriptions-item>
          <t-descriptions-item label="板材厚度">{{ product.thickness }}</t-descriptions-item>
          <t-descriptions-item label="表面工艺">{{ product.finish }}</t-descriptions-item>
          <t-descriptions-item label="供应商">{{ product.supplier }}</t-descriptions-item>
          <t-descriptions-item label="销售规格">{{ records.length }} 个</t-descriptions-item>
          <t-descriptions-item label="总库存">{{ stock }} 件</t-descriptions-item>
        </t-descriptions>
        <h2>宝贝详情</h2>
        <p>整桌出售，包含天然大理石桌面与金属桌架。桌面为镜面抛光，桌角圆润。桌架可选香槟金 U 形、哑黑梯形和黑色交叉三款。</p>
        <img :src="styles[0].image" alt="餐桌场景" class="detail-scene" />
      </div>
    </t-drawer>
    <Batch v-if="batchOpen" :rows="records" @close="batchOpen = false" />
    <AdminMediaPreviewDialog :visible="!!picture" :header="(picture?.name ?? '') + '桌架 · 规格图片'"
      @update:visible="v => { if (!v) picture = undefined }">
      <div v-if="picture" class="zdm-media-preview__group"><img :src="picture.image" :alt="picture.name" /></div>
    </AdminMediaPreviewDialog>
  </div>
</template>

<style scoped>
.pricing {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--zdm-admin-section-gap);
  font-variant-numeric: tabular-nums;
  color: var(--td-text-color-secondary);
}
.summary-card { padding-block: var(--td-comp-paddingTB-xl); }
.product-row, .workbar, .tools, .caption, .switcher, .product-actions, .legend,
.legend-group, .legend-group span, .name-row, .metadata, .savebar { display: flex; align-items: center; }
.product-row { gap: 20px; }
.hero-photo { width: 96px; height: 76px; }
.identity { min-width: 0; flex: 1; display: grid; gap: 10px; }
.name-row { flex-wrap: wrap; gap: 14px; }
h1, h2 { font: var(--td-font-title-large); font-weight: 400; color: var(--td-text-color-primary); }
.name-row strong { font: var(--td-font-title-medium); color: var(--td-text-color-primary); }
.divider { width: 1px; height: 18px; background: var(--td-component-stroke); }
.metadata { row-gap: 4px; flex-wrap: wrap; }
.metadata span:not(:last-child)::after {
  content: ''; display: inline-block; height: 12px; width: 1px; vertical-align: middle;
  margin-inline: 16px; background: var(--td-component-stroke);
}
.product-actions { gap: 20px; white-space: nowrap; }
.workbar { flex-wrap: wrap; justify-content: space-between; gap: 16px; margin-bottom: var(--td-comp-margin-xl); }
.missing { color: var(--td-warning-color-active); }
.tools, .caption { flex-wrap: wrap; gap: 22px; }
.switcher { gap: 10px; cursor: pointer; }
.price-body { min-width: 0; isolation: isolate; padding-block: var(--td-comp-paddingTB-xl); }
.legend { justify-content: space-between; gap: 18px; margin-top: 18px; font: var(--td-font-body-small); }
.legend-group { gap: 24px; }
.legend-group span { gap: 6px; }
.savebar {
  position: sticky; bottom: 0; z-index: 8; gap: 12px;
  padding-block: var(--td-comp-paddingTB-l);
}
.progress-text { margin-left: auto; }
.progress-text strong, .dirty { color: var(--td-brand-color); font: var(--td-font-mark-medium); }
.progress { width: 132px; }
.detail-stack { display: grid; gap: 22px; }
.detail-scene { width: 100%; border-radius: var(--td-radius-medium); }
.detail-photos { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px; }
.detail-photos .price-photo { width: 100%; aspect-ratio: 1; }
@media (max-height: 860px) {
  .summary-card, .price-body { padding-block: var(--td-comp-paddingTB-l); }
  .hero-photo { width: 80px; height: 64px; }
  .pricing { gap: var(--td-comp-margin-l); }
  .legend { margin-top: 12px; }
}
@media (max-width: 1350px) {
  .product-actions { align-items: flex-end; flex-direction: column-reverse; gap: 8px; }
  .product-row { gap: 16px; }
  .legend { flex-wrap: wrap; }
  .tools, .caption { gap: 14px; }
}
</style>
