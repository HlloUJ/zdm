<template>
  <t-tooltip v-model:visible="open" :disabled="!reason" placement="bottom-left" overlay-class-name="bh-unavailable-tip" :popper-options="below">
    <template #content>
      <div v-if="truncated">{{ product.name }}</div>
      <div>{{ reason }}</div>
    </template>
    <div class="bh-member" :class="['bh-member--' + mode, {
      'bh-member--priced': priced, 'bh-member--unavailable': !!reason,
      'bh-member--clickable': clickable, 'bh-member--search-match': highlighted
    }]"
      @focusin="open = !!reason" @focusout="open = false" @keydown.esc="open = false" :onClick="clickable ? viewDetail : undefined">
      <span v-if="mode !== 'text'" class="bh-thumb" :class="{
        'bh-thumb--service': product.kind === '服务',
        'bh-thumb--part': product.kind === '配件',
        'bh-thumb--inactive': !!productState
      }">
        <img v-if="product.image" :src="product.image" alt="">
        <t-icon v-else :name="product.icon || 'component-grid'" aria-hidden="true" />
        <span v-if="showSoldOut && product.sourceStatus === '已售完'" class="bh-sold-out-banner">已售完</span>
      </span>
      <div class="bh-member-copy">
        <div class="bh-member-title">
          <ProductTitle v-if="priced" :name="product.name" :reason="reason" :clickable="clickable" @truncated="truncated = $event" />
          <span v-else>{{ product.name }}</span>
          <span v-if="showQuantity" class="bh-quantity">×{{ member.quantity }}</span>
        </div>
        <div v-if="priced || meta !== 'none' || productState" class="bh-member-meta">
          <template v-if="priced">
            <ProductUnitPrice class="bh-unit-price" :product="product" />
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
import { isStockProduct, unavailableHint, unavailableState, type Member, type Product } from './fixtures';
import ProductTitle from './ProductTitle.vue';
import ProductUnitPrice from './ProductUnitPrice.vue';
const emit = defineEmits<{ detail: [product: Product] }>();
const props = withDefaults(defineProps<{
  member: Member; mode?: 'line' | 'tile' | 'small' | 'text';
  meta?: 'kind' | 'id' | 'both' | 'none'; showQuantity?: boolean; priced?: boolean; highlighted?: boolean; showSoldOut?: boolean;
}>(), { mode: 'line', meta: 'kind', showQuantity: true });
const product = computed(() => props.member.product);
const clickable = computed(() => props.priced && isStockProduct(product.value));
const productState = computed(() => unavailableState(product.value));
const archivedTag = computed(() => product.value.archivedTag ?? productState.value);
const reason = computed(() => props.priced ? unavailableHint(product.value) : undefined);
const open = ref(false);
const truncated = ref(false);
const below = { modifiers: [{ name: 'flip', enabled: false }] };
function viewDetail() {
  open.value = false;
  emit('detail', product.value);
}
</script>
