<script setup lang="ts">
import ProductIdCopy from '@/components/ProductIdCopy.vue'
import type {Sku} from './stock'
defineProps<{p:Pick<Sku,'id'|'name'|'spec'|'image'|'kind'|'productId'|'specId'>; details?:boolean; compact?:boolean}>()
</script>
<template>
  <div class="sku-item">
    <img v-if="p.image" :src="p.image" :alt="p.name" draggable="false">
    <div>
      <strong>{{p.name}}</strong>
      <div v-if="p.productId && !details" class="sku-code stock-id" :data-product-id="p.productId">
        商品ID：<span class="stock-id-value">{{p.productId}}<ProductIdCopy kind="商品" :value="p.productId" /></span>
      </div>
      <div v-else-if="p.specId && details" class="sku-code">{{p.spec}} · <span class="sku-spec-id">规格ID：{{p.specId}}<ProductIdCopy kind="规格" :value="p.specId"/></span></div>
      <div v-else class="sku-code">{{compact?p.spec:(details ? p.spec : p.kind)+' · '+p.id}}</div>
    </div>
  </div>
</template>
