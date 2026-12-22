<script setup lang="ts">
import { nextTick, computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import { LocationIcon, SearchIcon, UserIcon } from 'tdesign-icons-vue-next';
import type { FormInstanceFunctions } from 'tdesign-vue-next';
import { adminFeedback } from '@/components/foundation';
import { lineProblems } from '../confirmation';
import { locateValidationField, rejectFormSubmission } from '@/utils/submitValidation';
import { getChinaRegionLabel } from '@/utils/chinaRegions';
import { hasPermission } from '@/services/adminPermissions';
import { orderLineGroup } from '../lineOrder';
import { getLoginUser } from '@/services/auth';
import { listCashierOwners, checkCustomer, type EditOrder, type CashierOwner, type Checkout, type CustomerCheck } from './api';
import { money, type OrderLine } from './model';
import AddressInput from './AddressInput.vue';
import SingleLine from './SingleLine.vue';
import ProductPicture from './ProductPicture.vue';
import './checkout.css';

const props = defineProps<{ context: string; edit?: EditOrder; copy?: EditOrder; lines: OrderLine[]; total: number; saving: boolean }>();
const emit = defineEmits<{ back: []; confirm: [checkout: Checkout] }>();
const count = computed(() => props.lines.reduce((sum, item) => sum + item.quantity, 0));
function group(line: OrderLine) {
  return orderLineGroup(line.productId?.split(':', 1)[0], line.manualEntry ?? !line.specId);
}
const sortedLines = computed(() => [...props.lines].sort((a, b) => group(a) - group(b)));
const login = getLoginUser();
const canChooseOwner = !props.edit || hasPermission(login, 'store.order-management.sales.pending.terms');
const loginOwner = { id: String(login.id), name: login.name };
const current = props.copy ? { id: props.copy.ownerAccountId, name: props.copy.ownerName } : loginOwner;
const initialOwner = props.edit ? { id: props.edit.ownerAccountId, name: props.edit.ownerName } : current;
const blockedOwner = props.edit?.issues?.some(issue => issue.section === 'owner');
const responsible = ref(blockedOwner && canChooseOwner ? '' : initialOwner.id);
const owners = ref<CashierOwner[]>([initialOwner]);
const staffOptions = computed(() => owners.value.filter(item => item.id).map(item => ({ value: item.id, label: item.name })));
const pickerOpen = ref(false);
const loading = ref(false);
const roster = new AbortController();

async function loadOwners() {
  if (!canChooseOwner || loading.value) return;
  loading.value = true;
  try {
    const list = await listCashierOwners(props.context, roster.signal);
    if (roster.signal.aborted) return;
    if (props.copy && !list.some(item => item.id === loginOwner.id)) list.unshift(loginOwner);
    const available = list.some(item => item.id === current.id) ? list : [current, ...list];
    owners.value = blockedOwner || available.some(item => item.id === initialOwner.id) ? available : [initialOwner, ...available];
  } catch (error) {
    if (!roster.signal.aborted) adminFeedback.actionError({ action: '加载', target: '门店员工', error });
  } finally {
    loading.value = false;
  }
}
onMounted(loadOwners);

const saved = (props.edit ?? props.copy)?.contact;
const customer = reactive({ name: saved?.name ?? '', phone: saved?.phone ?? '' });
const other = reactive({ name: saved?.recipientName ?? '', phone: saved?.recipientPhone ?? '' });
const same = ref(false);
// 勾选仅切换展示来源，保留独立填写的收货人。编辑已同步的输入框时转为独立收货。
function recipientField(key:'name'|'phone'){
  return computed({
    get:()=>same.value ? customer[key] : other[key],
    set:(value:string)=>{
      if(same.value){
        Object.assign(other,customer);
        same.value=false;
      }
      other[key]=value;
    }
  });
}
const recipientName=recipientField('name');
const recipientPhone=recipientField('phone');

const region = ref(props.edit?.issues?.some(issue => issue.field === 'region') ? '' : saved?.regionCode ?? '');
const detail = ref(saved?.detail ?? '');
const remark = ref(props.edit?.note ?? '');
const match = ref<CustomerCheck>();
const nameHint = computed(() => match.value?.found && !match.value.name?.trim()
  ? '未在客户管理模块维护姓名' : '请输入姓名');
let lookup: AbortController | undefined;
const checking = ref(false);
function cancelLookup() {
  lookup?.abort();
  checking.value = false;
}
watch([responsible, () => customer.phone], ([owner], [previousOwner]) => {
  cancelLookup();
  const changingOwner = props.edit && owner !== previousOwner;
  if (!changingOwner && match.value?.name && customer.name === match.value.name) customer.name = '';
  match.value = undefined;
}, { flush: 'sync' });
onBeforeUnmount(() => {
  roster.abort();
  cancelLookup();
});

async function detect() {
  if (!responsible.value) return adminFeedback.warning('请选择订单负责人');
  if (!customer.phone.trim()) return adminFeedback.warning('请输入联系电话');
  cancelLookup();
  const controller = new AbortController();
  lookup = controller;
  checking.value = true;
  const before = customer.name;
  try {
    const result = await checkCustomer(props.context, responsible.value, customer.phone.trim(), controller.signal);
    if (controller.signal.aborted) return;
    match.value = result;
    if (result.name?.trim() && before === customer.name) customer.name = result.name;
  } catch (error) {
    if (!controller.signal.aborted) adminFeedback.actionError({ action: '检测', target: '客户', error });
  } finally {
    if (lookup === controller) checking.value = false;
  }
}

const form = ref<FormInstanceFunctions>();
const data = reactive({
  responsible, phone: computed(() => customer.phone), buyerName: computed(() => customer.name),
  recipientName, recipientPhone, address: computed(() => region.value ? region.value + detail.value : ''),
});
const submitted = ref(false);
const trigger = computed(() => submitted.value ? 'change' as const : 'submit' as const);
const required = (message: string) => [{ required: true, whitespace: true, message, trigger: trigger.value }];
const rules = computed(() => ({
  responsible: blockedOwner && !canChooseOwner ? [{
    validator: () => false, message: '订单负责人已不可用，请联系有权限的人员调整', trigger: trigger.value,
  }] : required('请选择订单负责人'), phone: required('请输入联系电话'), buyerName: required('请输入姓名'),
  recipientName: required('请输入姓名'), recipientPhone: required('请输入联系电话'),
  address: [
    ...required('请选择收货地址'),
    { validator: () => !region.value || !!detail.value.trim(), message: '请输入详细地址', trigger: trigger.value },
  ],
}));

const checkoutRoot = ref<HTMLElement>();
const checkSavedTotal = computed(() => props.edit?.issues?.some(issue => issue.section === 'total')
  && props.lines.length === props.edit.lines.length
  && props.lines.every((line, index) => line.lineId === props.edit?.lines[index]?.lineId
    && line.quantity === props.edit?.lines[index]?.quantity));

onMounted(async () => {
  if (!props.edit?.issues?.length || !form.value) return;
  await form.value.validate({ trigger: 'all' });
  submitted.value = true;
  await nextTick();
  const root = checkoutRoot.value;
  const first = root?.querySelector<HTMLElement>('.t-is-error, [data-form-error="true"]');
  if (root && first) locateValidationField(first.closest<HTMLElement>('.t-form__item') ?? first, root);
});

async function confirmCheckout() {
  if (!form.value || checking.value || props.saving) return;
  const result = await form.value.validate({ trigger: 'all' });
  submitted.value = true;
  if (result !== true) return rejectFormSubmission(form.value);
  emit('confirm', {
    ownerAccountId: responsible.value, note: remark.value,
    contact: {
      name: customer.name.trim(), phone: customer.phone.trim(),
      recipientName: recipientName.value.trim(), recipientPhone: recipientPhone.value.trim(),
      regionCode: region.value, region: saved?.regionCode === region.value && saved.region ? saved.region : getChinaRegionLabel(region.value), detail: detail.value.trim(),
    },
  });
}
</script>

<template>
  <section ref="checkoutRoot" class="cashier-checkout" aria-label="核对订单">
    <div class="sheet entry" :inert="saving">
      <t-form ref="form" class="contact" :data="data" :rules="rules" label-align="top"
        scroll-to-first-error="" :prevent-submit-default="true">
        <section class="checkout-owner" :data-open="pickerOpen">
          <t-form-item class="staff-field pair" name="responsible" label="订单负责人"
            label-align="left" label-width="auto" required-mark>
            <t-select v-model="responsible" :disabled="!canChooseOwner" clearable :options="staffOptions" aria-label="订单负责人"
              placeholder="请选择订单负责人" :loading="loading" @popup-visible-change="pickerOpen = $event"
              @focus="loadOwners" />
          </t-form-item>
        </section>
        <section class="buyer">
          <div class="section-title">
            <h3><UserIcon />下单人</h3>
            <t-tag v-if="match" variant="light" :theme="match.purchases ? 'primary' : 'success'" size="small" aria-live="polite">
              {{ match.purchases ? '已购买' + match.purchases + '次' : '新客' }}
            </t-tag>
          </div>
          <div class="pair">
            <t-form-item label="联系电话" name="phone" required-mark>
              <t-input v-model="customer.phone" placeholder="请输入联系电话" :maxlength="40" :show-limit-number="false">
                <template #suffix-icon>
                  <t-button variant="text" theme="primary" size="small" shape="square" class="detect"
                    title="检测客户及购买次数" aria-label="检测客户及购买次数" :loading="checking" @click.prevent="detect">
                    <template #icon><SearchIcon /></template>
                  </t-button>
                </template>
              </t-input>
            </t-form-item>
            <t-form-item label="姓名" name="buyerName" required-mark>
              <t-input v-model="customer.name" :placeholder="nameHint" :maxlength="80" :show-limit-number="false" />
            </t-form-item>
          </div>
        </section>
        <section class="shipping">
          <div class="section-title">
            <h3><LocationIcon />收货信息</h3>
            <t-checkbox v-model="same" class="same">同下单人</t-checkbox>
          </div>
          <div class="pair receiver">
            <t-form-item label="姓名" name="recipientName" required-mark>
              <t-input v-model="recipientName" placeholder="请输入姓名" :maxlength="80" :show-limit-number="false" />
            </t-form-item>
            <t-form-item label="联系电话" name="recipientPhone" required-mark>
              <t-input v-model="recipientPhone" placeholder="请输入联系电话" :maxlength="80" :show-limit-number="false" />
            </t-form-item>
          </div>
          <div class="fields">
            <t-form-item label="收货地址" name="address" required-mark>
              <AddressInput v-model:region="region" v-model:detail="detail" />
            </t-form-item>
          </div>
        </section>
        <section class="checkout-remark">
          <t-form-item label="订单备注">
            <t-textarea v-model="remark" aria-label="订单备注" placeholder="请输入备注" :maxlength="200"
              :autosize="{ minRows: 2, maxRows: 4 }" />
          </t-form-item>
        </section>
      </t-form>
    </div>
    <div class="sheet summary">
      <section class="goods">
        <div class="section-title"><h3>商品明细</h3><span>{{ lines.length }} 款 · {{ count }} 件</span></div>
        <t-alert v-if="edit?.issues && !lines.length" data-form-error="true" theme="error" message="请返回选品添加商品" />
        <div class="scrollable" tabindex="0" role="region" aria-label="商品列表">
          <div v-for="item in sortedLines" :key="item.id" class="line">
            <div class="identity">
              <ProductPicture :picture="item.picture" />
              <div class="item-copy">
                <SingleLine class="item-name" :text="item.name"/>
                <p>{{item.specification}}</p>
                <t-tag v-if="lineProblems(edit?.issues, lines, item)" theme="danger" variant="light"
                  data-form-error="true">{{ lineProblems(edit?.issues, lines, item) }}</t-tag>
                <p class="calculation">
                  <span>{{money(item.cents)}} × {{item.quantity}}</span>
                  <t-tag v-if="item.manualEntry ?? !item.specId" size="small" theme="warning" variant="light">手动添加</t-tag>
                  <t-tag v-if="item.customized" size="small" theme="primary" variant="light">定制</t-tag>
                </p>
              </div>
            </div>
            <b>{{ money(item.cents * item.quantity) }}</b>
          </div>
        </div>
      </section>
    </div>
    <div class="sheet checkout-foot">
      <div class="amount">订单总价<strong>{{ money(total) }}</strong></div>
      <t-tag v-if="checkSavedTotal" theme="danger" variant="light" data-form-error="true">订单金额异常，请核对后保存修改</t-tag>
      <div class="buttons">
        <t-button size="large" theme="default" :disabled="saving" @click="emit('back')">返回选品</t-button>
        <t-button size="large" class="confirm" :loading="saving" :disabled="checking || !lines.length" @click="confirmCheckout">{{ edit ? '保存修改' : '确认下单' }}</t-button>
      </div>
    </div>
  </section>
</template>
