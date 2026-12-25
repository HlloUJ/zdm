<script lang="ts">
export const detailLooks = [
  { id: 'A', name: '左图右文', width: 1080 },
  { id: 'B', name: '窄栏速览', width: 568 },
  { id: 'C', name: '规格优先', width: 860 },
  { id: 'D', name: '参数对照', width: 1000 },
  { id: 'E', name: '横幅大图', width: 800 },
] as const;
</script>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { Card, Divider, Text as TypographyText, Title as TypographyTitle } from 'tdesign-vue-next';
import { ZoomInIcon } from 'tdesign-icons-vue-next';
import ProductIdCopy from '@/components/ProductIdCopy.vue';
import type { sheetProductDetail } from './sheet-data';
import type { categoryFields } from './category-examples';
import SheetDetailFields from './SheetDetailFields.vue';

const props = defineProps<{
  product: ReturnType<typeof sheetProductDetail>;
  labels: Record<string, string>;
  look: typeof detailLooks[number]['id'] | 'adaptive';
  fields?: ReturnType<typeof categoryFields>;
}>();
defineEmits<{ preview: [image: { url: string; title: string }] }>();
const sku = computed(() => props.product.variants[0]);
const photo = computed(() => {
  const url = sku.value.specImage?.url;
  return url ? { url, title: '规格图片' }
    : { url: props.product.mainImageUrls[0] || props.product.image, title: '商品首图' };
});
const stacked = computed(() => props.look === 'D');
const heading = ref<HTMLElement>();
watch(() => sku.value.id, () => {
  if (props.fields) heading.value?.scrollIntoView({ block: 'center' });
}, { flush: 'post' });
</script>

<template>
  <Card :bordered="false" class="product-detail sheet-product">
    <div class="detail-grid" :data-detail="look">
      <button type="button" class="product-photo" :aria-label="'查看' + photo.title" @click="$emit('preview', photo)">
        <img :src="photo.url" :alt="product.name + ' ' + photo.title" />
        <span class="photo-caption" :title="photo.title"><ZoomInIcon /><span v-if="look !== 'B'">{{ photo.title }}</span></span>
      </button>
      <header ref="heading" class="product-heading">
        <h2 class="product-name" title="商品名称">{{ product.name }}</h2>
        <div class="detail-ids">
          <span><TypographyText theme="secondary">商品ID {{ product.id }}</TypographyText>
            <ProductIdCopy kind="商品" :value="product.id" />
          </span>
          <span v-if="fields"><TypographyText theme="secondary">规格ID {{ sku.id }}</TypographyText>
            <ProductIdCopy kind="规格" :value="sku.id" />
          </span>
        </div>
      </header>
      <template v-if="fields">
        <section class="spec-summary">
          <TypographyTitle level="h5">规格</TypographyTitle>
          <div class="spec-pairs">
            <div v-for="field in fields.dimensions" :key="field.label" class="spec-pair">
              <TypographyText v-if="field.label" theme="secondary">{{ field.label }}</TypographyText>
              <strong class="spec-value">{{ field.value }}</strong>
            </div>
          </div>
        </section>
        <SheetDetailFields :sales="fields.sales" :basic="fields.basic" />
      </template>
      <section v-else class="spec-attributes">
        <Divider />
        <t-descriptions size="small" title="规格属性" :column="stacked ? 1 : 2"
          :item-layout="stacked ? 'horizontal' : 'vertical'" :colon="false">
          <t-descriptions-item v-for="(value, key) in sku.salesAttributes" :key="key" :label="labels[key]">
            <strong class="spec-value">{{ value }}</strong>
          </t-descriptions-item>
        </t-descriptions>
      </section>
      <section v-if="!fields" class="product-attributes">
        <Divider />
        <t-descriptions size="small" title="商品属性" :column="stacked ? 1 : 3"
          :item-layout="stacked ? 'horizontal' : 'vertical'" :colon="false">
          <t-descriptions-item v-for="attr in product.attributes" :key="attr.attributeId" :label="attr.attributeName">
            {{ attr.value || '未填写' }}
          </t-descriptions-item>
        </t-descriptions>
      </section>
      <section v-if="!fields" class="basic-info">
        <Divider />
        <t-descriptions size="small" title="基础信息" :column="stacked ? 1 : 2"
          :table-layout="stacked ? 'fixed' : 'auto'" :colon="false">
          <t-descriptions-item label="商品分类">{{ product.category || '未填写' }}</t-descriptions-item>
          <t-descriptions-item label="供应商">{{ product.supplier || '未填写' }}</t-descriptions-item>
        </t-descriptions>
      </section>
      <section class="product-story">
        <Divider />
        <t-descriptions size="small" title="图文描述" :column="1" table-layout="auto" :colon="false"
          :item-layout="stacked || look === 'B' ? 'vertical' : 'horizontal'">
          <t-descriptions-item label="宝贝详情">
            <TypographyText>{{ product.detail || '暂无图文描述' }}</TypographyText>
          </t-descriptions-item>
        </t-descriptions>
      </section>
    </div>
  </Card>
</template>

<style scoped>
.detail-grid {
  display: grid;
  grid-template-columns: 48% minmax(0, 1fr);
  grid-template-areas:
    "photo name"
    "photo spec"
    "photo attrs"
    "photo base"
    "story story";
  column-gap: var(--td-comp-margin-xxxxl);
  align-items: start;
  overflow-wrap: anywhere;
}
.detail-grid > section { display: flow-root; min-width: 0; }
.product-heading {
  grid-area: name;
  display: flex;
  flex-direction: column;
  gap: var(--td-comp-margin-s);
}
.product-name {
  color: var(--td-text-color-primary);
  font: var(--td-font-headline-small);
  margin: 0;
}
.spec-attributes { grid-area: spec; }
.spec-value { font: var(--td-font-mark-medium); }
.product-attributes { grid-area: attrs; }
.basic-info { grid-area: base; }
.product-story { grid-area: story; }
.product-photo {
  grid-area: photo;
  position: relative;
  display: block;
  width: 100%;
  padding: 0;
  border: 0;
  background: transparent;
  cursor: zoom-in;
}
.product-photo img {
  display: block;
  width: 100%;
  aspect-ratio: 1;
  object-fit: contain;
  border-radius: var(--td-radius-large);
}
.photo-caption {
  position: absolute;
  inset-inline-end: var(--td-size-5);
  inset-block-end: var(--td-size-5);
  display: inline-flex;
  align-items: center;
  gap: var(--td-size-2);
  padding: var(--td-size-2) var(--td-size-4);
  border-radius: var(--td-radius-medium);
  background: var(--td-bg-color-container);
  font: var(--td-font-body-small);
  color: var(--td-text-color-secondary);
}
.product-photo:is(:hover, :focus-visible) .photo-caption { color: var(--td-brand-color); }
[data-detail="B"] {
  grid-template-columns: 112px minmax(0, 1fr);
  grid-template-areas:
    "photo name"
    "spec spec"
    "attrs attrs"
    "base base"
    "story story";
  column-gap: var(--td-comp-margin-xl);
}
[data-detail="B"] .product-heading { align-self: center; }
[data-detail="B"] .product-name { font: var(--td-font-title-extraLarge); }
[data-detail="B"] .photo-caption { inset: auto var(--td-size-2) var(--td-size-2) auto; }
[data-detail="C"] {
  grid-template-columns: 30% minmax(0, 1fr);
  grid-template-areas:
    "photo name"
    "photo spec"
    "attrs attrs"
    "base base"
    "story story";
  column-gap: var(--td-comp-margin-xxxl);
}
[data-detail="C"] .product-heading { align-self: center; }
[data-detail="C"] .spec-value { font: var(--td-font-title-extraLarge); }
[data-detail="D"] {
  grid-template-columns: minmax(0, 1fr) 46%;
  grid-template-areas:
    "name photo"
    "spec photo"
    "attrs photo"
    "base story";
}
[data-detail="E"] {
  grid-template-columns: 40% minmax(0, 1fr);
  grid-template-areas:
    "name name"
    "photo photo"
    "spec attrs"
    "base base"
    "story story";
  column-gap: var(--td-comp-margin-xxl);
}
[data-detail="E"] .product-heading {
  flex-flow: row wrap;
  align-items: center;
  justify-content: space-between;
  margin-bottom: var(--td-comp-margin-xl);
}
[data-detail="E"] .product-photo img {
  aspect-ratio: 2.6;
  object-fit: cover;
  object-position: center 52%;
}
[data-detail="adaptive"] {
  grid-template-columns: 164px minmax(0, 1fr);
  grid-template-areas:
    "photo name"
    "photo spec"
    "fields fields"
    "story story";
  column-gap: var(--td-comp-margin-xxxl);
}
[data-detail="adaptive"] .product-heading { align-self: center; min-width: 0; }
[data-detail="adaptive"] .detail-ids {
  display: flex;
  flex-wrap: wrap;
  gap: var(--td-comp-margin-xs) var(--td-comp-margin-xl);
}
[data-detail="adaptive"] .detail-ids > span { white-space: nowrap; }
.spec-summary { grid-area: spec; align-self: end; }
.spec-pairs {
  display: flex;
  flex-wrap: wrap;
  gap: var(--td-comp-margin-s) var(--td-comp-margin-xxxl);
}
.spec-pair { min-width: 0; }
.spec-pair .spec-value { margin-inline-start: var(--td-comp-margin-m); font: var(--td-font-title-medium); }
@media (max-width: 860px) {
  .detail-grid { column-gap: var(--td-comp-margin-xl); }
}
@media (max-width: 720px) {
  .detail-grid {
    grid-template-columns: minmax(0, 1fr);
    grid-template-areas: "name" "photo" "spec" "attrs" "base" "story";
  }
  .product-photo { width: min(100%, 280px); margin-block-start: var(--td-comp-margin-l); }
  [data-detail="E"] .product-photo { width: 100%; margin-block-start: 0; }
  [data-detail="adaptive"] {
    grid-template-columns: 112px minmax(0, 1fr);
    grid-template-areas: "photo name" "spec spec" "fields fields" "story story";
  }
  [data-detail="adaptive"] .product-photo { width: 100%; margin-block-start: 0; }
  .spec-pairs { column-gap: var(--td-comp-margin-xl); }
  [data-detail="adaptive"] .product-name { font: var(--td-font-title-extraLarge); }
}
@media (max-width: 440px) {
  [data-detail="adaptive"] { grid-template-columns: 88px minmax(0, 1fr); }
  [data-detail="adaptive"] .photo-caption > span { display: none; }
}
</style>
