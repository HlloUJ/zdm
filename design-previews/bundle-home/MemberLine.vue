<template>
  <t-tooltip v-model:visible="open" :disabled="!reason" placement="bottom-left" overlay-class-name="bh-unavailable-tip" :popper-options="below">
    <template #content>
      <div v-if="truncated">{{ product.name }}</div>
      <div>{{ reason }}</div>
    </template>
    <div class="bh-member" :class="['bh-member--' + mode, { 'bh-member--priced': priced, 'bh-member--unavailable': !!reason }]"
      :tabindex="reason ? 0 : undefined" :role="reason ? 'group' : undefined"
      :aria-label="reason ? product.name + '，' + reason : undefined"
      @focus.self="open = !!reason" @blur.self="open = false" @keydown.esc="open = false">
      <span v-if="mode !== 'text'" class="bh-thumb" :class="{
        'bh-thumb--service': product.kind === '服务',
        'bh-thumb--part': product.kind === '配件',
        'bh-thumb--inactive': !!productState
      }" aria-hidden="true">
        <img v-if="product.image" :src="product.image" alt="">
        <t-icon v-else :name="product.icon || 'component-grid'" />
      </span>
      <div class="bh-member-copy">
        <div class="bh-member-title">
          <ProductTitle v-if="priced" :name="product.name" :plain="!!reason" @truncated="truncated = $event" />
          <span v-else>{{ product.name }}</span>
          <span v-if="showQuantity" class="bh-quantity">×{{ member.quantity }}</span>
          <t-tag v-if="priced" size="small" variant="light" :theme="reason ? 'default' : kindTags[product.kind].theme"
            :title="reason ? undefined : product.kind" :aria-label="product.kind">{{ kindTags[product.kind].text }}</t-tag>
        </div>
        <div v-if="priced || meta !== 'none' || productState" class="bh-member-meta">
          <template v-if="priced">
            <span class="bh-unit-price" :class="{ 'bh-missing': !product.price }">{{ product.price ? money(product.price) : '缺价' }}</span>
            <span v-if="meta === 'both' || meta === 'id'">ID {{ product.id }}</span>
          </template>
          <span v-else-if="meta === 'both'">{{ product.kind }} · {{ product.id }}</span>
          <span v-else-if="meta === 'kind'">{{ product.kind }}</span>
          <span v-else-if="meta === 'id'">ID {{ product.id }}</span>
          <t-tag v-if="!priced && productState" size="small" variant="light"
            :theme="archivedTag === '已删除' ? 'danger' : 'warning'">{{ archivedTag }}</t-tag>
        </div>
      </div>
    </div>
  </t-tooltip>
</template>
<script setup lang="ts">
import { computed, ref } from 'vue';
import { money, unavailableState, type Member } from './fixtures';
import ProductTitle from './ProductTitle.vue';
const kindTags = {
  成品现货: { text: '成', theme: 'primary' },
  配件: { text: '配', theme: 'warning' },
  服务: { text: '服', theme: 'success' },
} as const;
const props = withDefaults(defineProps<{
  member: Member; mode?: 'line' | 'tile' | 'small' | 'text';
  meta?: 'kind' | 'id' | 'both' | 'none'; showQuantity?: boolean; priced?: boolean;
}>(), { mode: 'line', meta: 'kind', showQuantity: true });
const product = computed(() => props.member.product);
const productState = computed(() => unavailableState(product.value));
const archivedTag = computed(() => product.value.archivedTag ?? productState.value);
const reason = computed(() => props.priced && productState.value ? '该商品' + productState.value : '');
const open = ref(false);
const truncated = ref(false);
const below = { modifiers: [{ name: 'flip', enabled: false }] };
</script>
