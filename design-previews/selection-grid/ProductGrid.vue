<script setup lang="ts">
import { ShopIcon } from 'tdesign-icons-vue-next'
type Item = { name: string; imageUrl: string; price: string; addedToStore: boolean; canAdd: boolean }
defineProps<{ products: Item[]; variant: string }>()
const emit = defineEmits<{ detail: [item: Item]; add: [item: Item] }>()
</script>

<template>
  <div class="product-grid samples" :data-layout="variant">
    <t-card v-for="p in products" :key="p.imageUrl" class="product-card" :hover-shadow="false"
      :bordered="false" :body-style="{ padding: '0' }" tabindex="0" role="button"
      :aria-label="'查看' + p.name + '详情'" @click="emit('detail', p)"
      @keydown.enter.self="emit('detail', p)" @keydown.space.prevent.self="emit('detail', p)">
      <div class="sample">
        <div class="product-image"><img :src="p.imageUrl" :alt="p.name" /></div>
        <div v-if="p.addedToStore" class="image-tags">
          <t-tag theme="primary" variant="light"><template #icon><ShopIcon /></template>已加入门店</t-tag>
        </div>
        <div class="product-name">{{ p.name }}</div>
        <div class="price"><span>¥</span> {{ p.price }}</div>
        <div class="card-actions">
          <t-button variant="base" theme="primary" :disabled="!p.canAdd"
            :size="variant === '02' ? 'medium' : 'small'"
            @click.stop="emit('add', p)">加入清单</t-button>
        </div>
      </div>
    </t-card>
  </div>
</template>
