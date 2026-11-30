<template>
  <AdminFormDialog ref="formRoot" visible :data="{ members }" :header="dragSelection ? '' : editorTitle"
    :aria-label="editorTitle" :close-btn="!dragSelection" :dialog-class-name="dragSelection ? 'ds-dialog' : ''"
    :confirmation="{ kind: 'form', mode: original ? 'edit' : 'create' }" confirm-function="save"
    :mode="dragSelection ? 'full-screen' : 'modal'" :width="dragSelection ? '100%' : plan ? 'min(1200px, 95vw)' : '650px'"
    :form-layout="plan ? 'custom' : 'single-column'"
    @confirm="save" @update:visible="value => { if (!value) $emit('cancel') }">
    <OrderWorkbench v-if="plan" :plan="plan" :catalog="catalog" :model-value="members" :drag-selection="dragSelection"
      :editing="Boolean(original)" :error-message="error" :detail-product="detailProduct"
      @update:model-value="value => { members = value; error = '' }" @detail="$emit('detail', $event)" />
    <t-form-item v-else label="成员商品" name="members" required-mark :data-form-error="error ? true : undefined">
      <t-select :value="members.map(item => item.product.id)" :options="options" multiple filterable
        :min-collapsed-num="1" :status="error ? 'error' : undefined" placeholder="请选择成员商品" @change="changeProducts" />
    </t-form-item>
    <template #after v-if="!plan">
      <div class="bh-edit-list">
        <div v-for="member in members" :key="member.product.id" class="bh-edit-line">
          <MemberLine :member="member" mode="small" meta="both" :show-quantity="false" :priced="priced" @detail="$emit('detail', $event)" />
          <MemberQuantity v-model="member.quantity" :product="member.product" />
          <t-link theme="danger" @click="members = members.filter(item => item.product.id !== member.product.id)">移除</t-link>
        </div>
      </div>
      <p v-if="error" role="alert" class="bh-error">{{ error }}</p>
      <div v-if="members.length" class="bh-edit-sum"><span>组合参考价</span><BundlePrice :members="members" /></div>
    </template>
    <p v-if="plan && !dragSelection && error" role="alert" class="bh-error" data-form-error="true">{{ error }}</p>
  </AdminFormDialog>
</template>
<script setup lang="ts">
import { computed, ref } from 'vue';
import AdminFormDialog from '../../src/components/foundation/official/AdminFormDialog.vue';
import { rejectFormSubmission } from '../../src/utils/submitValidation';
import { membership, unavailableState, type Bundle, type Member, type Product } from './fixtures';
import BundlePrice from './BundlePrice.vue';
import MemberLine from './MemberLine.vue';
import MemberQuantity from './editor/MemberQuantity.vue';
import OrderWorkbench from './editor/OrderWorkbench.vue';
import './editor/editor.css';
const props = defineProps<{ original?: Bundle; draft?: Member[]; plan?: string; dragSelection?: boolean; detailProduct?: Product;
  bundles: Bundle[]; catalog: Product[]; priced: boolean }>();
const emit = defineEmits<{ cancel: []; save: [members: Member[]]; detail: [product: Product] }>();
const formRoot = ref<InstanceType<typeof AdminFormDialog> | null>(null);
const editorTitle = computed(() => props.original ? '编辑套装' : props.priced ? '新增组合套装' : '新增套装');
const members = ref<Member[]>((props.original?.members ?? props.draft ?? []).map(item => ({
  ...item, quantity: item.product.kind === '服务' ? 1 : item.quantity,
})));
const error = ref('');
const options = computed(() => props.catalog.filter(product => !unavailableState(product) || members.value.some(item => item.product.id === product.id))
  .map(product => ({ value: product.id, label: product.name + ' · ' + product.id, disabled: Boolean(unavailableState(product)) })));
function changeProducts(ids: unknown) {
  if (!Array.isArray(ids)) return;
  const source = new Map(props.catalog.map(product => [product.id, product]));
  members.value = ids.flatMap(id => {
    const existing = members.value.find(item => item.product.id === id);
    const product = source.get(String(id));
    return existing ? [existing] : product && !unavailableState(product) ? [{ product, quantity: 1 }] : [];
  });
  error.value = '';
}
function save() {
  if (members.value.length < 2) error.value = '每套至少包含两款不同商品';
  else if (members.value.some(item => !Number.isInteger(item.quantity) || item.quantity < 1)) error.value = '默认数量须为正整数';
  else if (props.bundles.some(bundle => bundle.id !== props.original?.id && membership(bundle.members) === membership(members.value))) error.value = '组合已存在';
  else { emit('save', members.value); return; }
  return rejectFormSubmission(formRoot.value);
}
</script>
