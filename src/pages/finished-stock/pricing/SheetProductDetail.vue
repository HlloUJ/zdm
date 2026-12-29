<script setup lang="ts">
import { computed } from 'vue';
import { Card, Divider, Text as TypographyText, Title as TypographyTitle } from 'tdesign-vue-next';
import { ZoomInIcon } from 'tdesign-icons-vue-next';
import ProductIdCopy from '@/components/ProductIdCopy.vue';
import { categoryFields, picture, type DetailRow } from './sheet-data';
import SheetDetailFields from '@/components/product-detail/SheetDetailFields.vue';
import HistoricalRichText from '../management/components/HistoricalRichText.vue';
import DOMPurify from 'dompurify';
import defaultImage from '@/pages/store-services/default-image.png';

const props = defineProps<{ row: DetailRow; labels: Record<string, string> }>();
const emit = defineEmits<{ preview: [image: { url: string; title: string; video?: boolean }] }>();
const product = computed(() => props.row.product);
const sku = computed(() => props.row.sku);
const fields = computed(() => categoryFields(props.row, props.labels));
const photo = computed(() => ({
  url: picture(props.row), title: sku.value.specImage?.url ? '规格图片' : '商品首图',
}));
const description = computed(() => DOMPurify.sanitize(product.value.detail));
const media = computed(() => {
  const doc = new DOMParser().parseFromString(description.value, 'text/html');
  return Array.from(doc.querySelectorAll('img[src], video[src]'), el => ({
    resource: { available: true, url: el.getAttribute('src')!, mediaType: el.tagName === 'VIDEO' ? 'video' : 'image' },
  }));
});
function preview(resource: { url?: string; mediaType: string }) {
  if (resource.url) emit('preview', { url: resource.url, title: '宝贝详情', video: resource.mediaType === 'video' });
}
</script>

<template>
  <Card :bordered="false" class="product-detail sheet-product">
    <div class="detail-grid" data-detail="adaptive">
      <button type="button" class="product-photo" :disabled="!photo.url" :aria-label="'查看' + photo.title" @click="$emit('preview', photo)">
        <img :src="photo.url || defaultImage" :alt="product.name + ' ' + photo.title" />
        <span v-if="photo.url" class="photo-caption" :title="photo.title"><ZoomInIcon /><span>{{ photo.title }}</span></span>
      </button>
      <header class="product-heading">
        <h2 class="product-name" title="商品名称">{{ product.name }}</h2>
        <TypographyText class="product-category" theme="secondary">{{ product.category }}</TypographyText>
        <div class="detail-ids">
          <span><TypographyText theme="secondary">商品ID {{ product.id }}</TypographyText>
            <ProductIdCopy kind="商品" :value="product.id" />
          </span>
          <span><TypographyText theme="secondary">规格ID {{ sku.id }}</TypographyText>
            <ProductIdCopy kind="规格" :value="sku.id" />
          </span>
        </div>
      </header>
      <section class="spec-summary" :class="{ 'single-spec': !fields.dimensions[0].label }">
        <TypographyTitle level="h5">规格</TypographyTitle>
        <div class="spec-pairs">
          <div v-for="field in fields.dimensions" :key="field.label" class="spec-pair">
            <TypographyText v-if="field.label" theme="secondary">{{ field.label }}</TypographyText>
            <span class="spec-value">{{ field.value }}</span>
          </div>
        </div>
      </section>
      <SheetDetailFields :sales="fields.sales" :basic="fields.basic" />
      <section class="product-story">
        <Divider />
        <TypographyTitle level="h5">图文描述</TypographyTitle>
        <HistoricalRichText v-if="description" :html="description" :media="media" @preview="preview" />
        <TypographyText v-else>暂无图文描述</TypographyText>
      </section>
    </div>
  </Card>
</template>

<style scoped>
.detail-grid {
  display: grid;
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
.spec-summary.single-spec {
  display: flex;
  align-items: baseline;
  gap: var(--td-comp-margin-m);
}
.spec-pairs {
  min-width: 0;
  display: flex;
  flex-wrap: wrap;
  gap: var(--td-comp-margin-s) var(--td-comp-margin-xxxl);
}
.spec-pair { min-width: 0; }
.spec-value { font: var(--td-font-body-medium); }
.spec-pair .spec-value:not(:only-child) { margin-inline-start: var(--td-comp-margin-m); }
@media (max-width: 860px) {
  .detail-grid { column-gap: var(--td-comp-margin-xl); }
}
@media (max-width: 720px) {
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
