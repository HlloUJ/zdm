<script setup lang="ts">
import { computed } from 'vue';
import { Card, Divider, Text as TypographyText, Title as TypographyTitle } from 'tdesign-vue-next';
import { ZoomInIcon } from 'tdesign-icons-vue-next';
import ProductIdCopy from '@/components/ProductIdCopy.vue';
import type { SlabItem } from '../shared/slabPageModel';
import defaultImage from '@/pages/store-services/default-image.png';
import { photo, area } from './sheet-data';
import SheetDetailFields from './SheetDetailFields.vue';

const props = defineProps<{ slab: SlabItem }>();
defineEmits<{ preview: [image: { url: string; title: string; video?: boolean }] }>();
const cover = computed(() => photo(props.slab));
const millimeters = (value?: number) => value == null ? '—' : value + ' mm';
const sizes = computed(() => [
  { label: '长', value: millimeters(props.slab.lengthMm) },
  { label: '宽', value: millimeters(props.slab.widthMm) },
  { label: '高', value: millimeters(props.slab.thicknessMm) },
  { label: '面积', value: area(props.slab) },
]);
const basic = computed(() => {
  const slab = props.slab;
  return [
    { label: '品种', value: slab.variety },
    { label: '产地', value: slab.origin },
    { label: '纹理', value: slab.texture },
    { label: '色系', value: slab.color },
    { label: '等级', value: slab.grade },
    { label: '±误差', value: millimeters(slab.toleranceMm) },
    ...([1, 2, 3, 4] as const).flatMap(i => {
      const length = slab[`corner${i}LengthMm`], width = slab[`corner${i}WidthMm`];
      if (!length && !width) return [];
      return [{ label: '扣角' + i + '（长 × 宽）', value: (length ?? '—') + ' × ' + (width ?? '—') + ' mm' }];
    }),
  ];
});
const sales = computed(() => [
  ...('tenant' in props.slab && typeof props.slab.tenant === 'string' && props.slab.tenant
    ? [{ label: '供应商', value: props.slab.tenant }] : []),
  { label: '荒料编号', value: props.slab.blockNo },
]);
const media = computed(() => [
  { title: '扫描图', url: props.slab.scanImageUrl || '' },
  { title: '设计图', url: props.slab.designImageUrl || '' },
  { title: '视频', url: props.slab.videoUrl || '', video: true },
].filter(image => image.url && image.url !== cover.value.url));
</script>

<template>
  <Card :bordered="false" class="product-detail sheet-product">
    <div class="detail-grid">
      <button type="button" class="product-photo" :disabled="!cover.url" :aria-label="cover.url ? '查看' + cover.title : '暂无主图'" @click="$emit('preview', cover)">
        <img :src="cover.url || defaultImage" :alt="slab.name + ' ' + cover.title" />
        <span v-if="cover.url" class="photo-caption"><ZoomInIcon /><span>{{ cover.title }}</span></span>
      </button>
      <header class="product-heading">
        <h2 class="product-name">{{ slab.name }}</h2>
        <div class="detail-ids">
          <span><TypographyText theme="secondary">商品ID {{ slab.id }}</TypographyText>
            <ProductIdCopy kind="商品" :value="slab.id" />
          </span>
          <span><TypographyText theme="secondary">大板编号 {{ slab.code || '—' }}</TypographyText></span>
        </div>
      </header>
      <section class="size-summary">
        <TypographyTitle level="h5">尺寸</TypographyTitle>
        <div class="size-pairs">
          <div v-for="field in sizes" :key="field.label">
            <TypographyText theme="secondary">{{ field.label }}</TypographyText>
            <strong>{{ field.value }}</strong>
          </div>
        </div>
      </section>
      <SheetDetailFields :sales="sales" :basic="basic" />
      <section v-if="media.length" class="product-story">
        <Divider />
        <TypographyTitle level="h5">图文描述</TypographyTitle>
        <div class="media-list">
          <button v-for="item in media" :key="item.title" type="button" :aria-label="'查看' + item.title"
            class="product-photo" @click="$emit('preview', item)">
            <video v-if="item.video" :src="item.url" :poster="slab.videoCoverUrl" muted playsinline preload="metadata" />
            <img v-else :src="item.url" :alt="slab.name + ' ' + item.title" />
            <span class="photo-caption"><ZoomInIcon /><span>{{ item.title }}</span></span>
          </button>
        </div>
      </section>
    </div>
  </Card>
</template>

<style scoped>
.detail-grid {
  display: grid;
  grid-template-columns: 164px minmax(0, 1fr);
  grid-template-areas:
    "photo name"
    "photo size"
    "fields fields"
    "story story";
  column-gap: var(--td-comp-margin-xxxl);
  align-items: start;
  overflow-wrap: anywhere;
}
.detail-grid > section { display: flow-root; min-width: 0; }
.product-heading {
  grid-area: name;
  display: flex;
  flex-direction: column;
  align-self: center;
  min-width: 0;
  gap: var(--td-comp-margin-s);
}
.product-name {
  color: var(--td-text-color-primary);
  font: var(--td-font-headline-small);
  margin: 0;
}
.detail-ids {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: var(--td-comp-margin-xs) var(--td-comp-margin-xl);
}
.detail-ids > span:first-child { white-space: nowrap; }
.size-summary { grid-area: size; align-self: end; }
.size-pairs, .media-list {
  display: flex;
  flex-wrap: wrap;
  gap: var(--td-comp-margin-s) var(--td-comp-margin-xxxl);
}
.size-pairs strong {
  margin-inline-start: var(--td-comp-margin-m);
  font: var(--td-font-title-medium);
}
.product-story { grid-area: story; }
.detail-grid > .product-photo { grid-area: photo; }
.product-photo {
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
.media-list { gap: var(--td-comp-margin-l); margin-top: var(--td-comp-margin-xl); }
.media-list .product-photo { width: min(100%, 218px); }
.media-list :is(img, video) { display: block; width: 100%; aspect-ratio: 2; object-fit: cover; }
.product-photo:disabled { cursor: default; }
@media (max-width: 860px) {
  .detail-grid { column-gap: var(--td-comp-margin-xl); }
}
@media (max-width: 720px) {
  .detail-grid {
    grid-template-columns: 112px minmax(0, 1fr);
    grid-template-areas: "photo name" "size size" "fields fields" "story story";
  }
  .size-pairs { column-gap: var(--td-comp-margin-xl); }
  .product-name { font: var(--td-font-title-extraLarge); }
}
@media (max-width: 440px) {
  .detail-grid { grid-template-columns: 88px minmax(0, 1fr); }
  .detail-grid > .product-photo .photo-caption > span { display: none; }
}
</style>
