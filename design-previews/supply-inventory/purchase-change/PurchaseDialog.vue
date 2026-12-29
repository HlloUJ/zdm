<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import {
  Descriptions as TDescriptions, DescriptionsItem as TDescriptionsItem,
  Textarea as TTextarea, Timeline as TTimeline, TimelineItem as TTimelineItem,
} from 'tdesign-vue-next'
import { ArrowRightIcon, LayersIcon, LocationIcon, SwapIcon } from 'tdesign-icons-vue-next'
import { AdminFormDialog } from '@/components/foundation'
import { formConfirmation } from '@/components/foundation/actions/confirmation'
import { fieldFeedback } from '@/utils/formValidation'
import { rejectFormSubmission } from '@/utils/submitValidation'
import LocationAddress from '../simple/LocationAddress.vue'
import SiteComposition from '../simple/SiteComposition.vue'
import PurchaseStatus from '../simple/PurchaseStatus.vue'
import Product from '../simple/Product.vue'
import { external, own } from '../simple/stock'
import { lookup } from '../receipt/locations'
import StockCounts from './StockCounts.vue'
import ProviderField from './ProviderField.vue'
import { line, product, type Variant } from './fixtures'

const props = defineProps<{ variant: Variant; toUnpaid: boolean }>()
const emit = defineEmits<{ close: [simulatedSave: boolean] }>()
// Preview remounts on a change of layout or sample row. No application state is used.
const { id, width } = props.variant
const position = line(props.toUnpaid)
const target = props.toUnpaid ? external : own
const form = ref<InstanceType<typeof AdminFormDialog>>()
const fields = reactive({ provider: '', quantity: '', note: '' })
const attempted = ref(false)
const organisation = computed(() => lookup(fields.provider))
const providerMissing = computed(() => props.toUnpaid && !organisation.value)
const providerInvalid = computed(() => attempted.value && providerMissing.value)
const amount = computed(() => Number(fields.quantity))
const error = computed(() => {
  if (!fields.quantity) return attempted.value ? '请输入变更数量' : ''
  if (!/^\d+$/.test(fields.quantity) || !Number.isSafeInteger(amount.value) || amount.value < 1)
    return '请输入大于 0 的整数'
  return amount.value > position.available ? '本次最多可变更 ' + position.available : ''
})
const ready = computed(() => !providerMissing.value && !!fields.quantity && !error.value)
const other = props.toUnpaid ? 0 : 5
const result = computed(() => ready.value ? [
  { type: position.stockType, provider: position.provider, before: position.total, after: position.total - amount.value },
  { type: target, provider: organisation.value?.name, before: other, after: other + amount.value },
] : [])
function confirm() {
  attempted.value = true
  if (!ready.value) return rejectFormSubmission(form.value)
  emit('close', true)
}
</script>

<template>
  <AdminFormDialog ref="form" :visible="true" header="购买变更" :data="fields"
    :width="'min(' + width + 'px, 94vw)'" :label-width="96"
    :dialog-style="{ maxHeight: 'calc(100dvh - var(--preview-inset))', display: 'flex', flexDirection: 'column' }"
    dialog-class-name="stock-dialog purchase-dialog" confirm-function="save"
    :confirmation="formConfirmation('edit')" :confirm-btn="{ disabled: !!fields.quantity && !!error }"
    close-on-overlay-click @confirm="confirm" @close="emit('close', false)">

    <div class="purchase-view" :data-version="id">
      <header class="item-summary issue-product"><Product :p="product" details/></header>
      <div class="purchase-body">
        <!-- 02. A single read-only line separates the source facts from the editable fields. -->
        <template v-if="id === '02'">
          <section class="place-row" aria-label="存储地点">
            <span class="row-caption">存储地点</span>
            <LocationAddress for-issue :position="position"/>
          </section>
          <section class="balance-strip" aria-label="当前库存">
            <div class="balance-state">
              <span class="subtle">当前购买状态</span>
              <SiteComposition :position="position"/>
            </div>
            <StockCounts :position="position"/>
          </section>
        </template>

        <!-- 03. The location and stock stay in one reference column. -->
        <aside v-else-if="id === '03'" class="reference-pane">
          <section>
            <h3 class="caption"><LocationIcon/>存储地点</h3>
            <LocationAddress for-issue :position="position"/>
          </section>
          <section>
            <div class="purchase-pair">
              <h3 class="caption"><LayersIcon/>当前库存</h3>
              <SiteComposition :position="position"/>
            </div>
            <StockCounts :position="position"/>
          </section>
        </aside>

        <!-- 04. Show the direction once, and group the picker with its destination. -->
        <template v-else-if="id === '04'">
          <section class="place-row" aria-label="存储地点">
            <span class="row-caption">存储地点</span>
            <LocationAddress for-issue :position="position"/>
          </section>
          <section class="transition" aria-label="购买状态变更">
            <div class="transition-column">
              <div class="state-pair"><span class="subtle">当前状态</span><SiteComposition :position="position"/></div>
              <StockCounts :position="position"/>
            </div>
            <ArrowRightIcon class="change-arrow" aria-hidden="true"/>
            <div class="transition-column">
              <div class="state-pair"><span class="subtle">变更为</span><PurchaseStatus :type="target"/></div>
              <ProviderField v-if="toUnpaid" v-model="fields.provider" :invalid="providerInvalid"/>
              <span v-else class="subtle">仍存放在{{ position.warehouse }}</span>
            </div>
          </section>
        </template>

        <!-- 05. Bordered descriptions keep the read-only values aligned like a stock record. -->
        <TDescriptions v-else-if="id === '05'" bordered :column="1" :colon="false"
          size="small" :label-style="{ width: '96px', whiteSpace: 'nowrap' }">
          <TDescriptionsItem label="存储地点"><LocationAddress for-issue :position="position"/></TDescriptionsItem>
          <TDescriptionsItem label="当前库存">
            <div class="record-balance">
              <SiteComposition :position="position"/>
              <StockCounts :position="position"/>
            </div>
          </TDescriptionsItem>
          <TDescriptionsItem label="变更为"><PurchaseStatus :type="target"/></TDescriptionsItem>
        </TDescriptions>

        <!-- 06. Arrange source and destination along one reading path. -->
        <TTimeline v-else class="purchase-path" mode="same">
          <TTimelineItem>
            <template #dot><LocationIcon/></template>
            <h3 class="caption">存储地点</h3>
            <LocationAddress for-issue :position="position"/>
          </TTimelineItem>
          <TTimelineItem>
            <template #dot><LayersIcon/></template>
            <div class="state-pair">
              <h3 class="caption">当前库存</h3><SiteComposition :position="position"/>
            </div>
            <StockCounts :position="position"/>
          </TTimelineItem>
          <TTimelineItem>
            <template #dot><SwapIcon/></template>
            <div class="state-pair">
              <h3 class="caption">变更为</h3><PurchaseStatus :type="target"/>
            </div>
            <div v-if="toUnpaid" class="path-supplier">
              <ProviderField v-model="fields.provider" :invalid="providerInvalid"/>
            </div>
          </TTimelineItem>
        </TTimeline>

        <section class="edit-fields" aria-label="本次变更">
          <div v-if="id === '03'" class="pane-direction">
            <h3 class="caption">变更为</h3>
            <PurchaseStatus :type="target"/>
          </div>
          <t-form-item v-else-if="id === '02'" label="变更为">
            <PurchaseStatus :type="target"/>
          </t-form-item>
          <ProviderField v-if="toUnpaid && id !== '04' && id !== '06'" v-model="fields.provider" :invalid="providerInvalid"/>
          <t-form-item label="变更数量" name="quantity" required-mark v-bind="fieldFeedback(error, error)">
            <t-input v-model="fields.quantity" clearable placeholder="请输入变更数量"
              aria-label="变更数量" :input-props="{ inputmode: 'numeric' }" :status="error ? 'error' : undefined">
              <template #suffix><span class="limit">/{{ position.available }}（可变更数）</span></template>
            </t-input>
          </t-form-item>
          <t-form-item label="备注" name="note">
            <TTextarea v-model="fields.note" :maxlength="200" :autosize="{}" placeholder="请输入备注" aria-label="备注"/>
          </t-form-item>
        </section>
      </div>
    </div>
    <template v-if="ready" #after>
      <div class="stock-effect" aria-live="polite" data-projection>
        <div class="effect-rows">
          <div class="change-line" v-for="row in result" :key="row.type">
            <span><PurchaseStatus :type="row.type"/><span class="field-hint" v-if="row.provider"> · {{ row.provider }}</span></span>
            <span class="change-numbers">{{ row.before }}<ArrowRightIcon aria-label="变为"/><strong>{{ row.after }}</strong></span>
          </div>
        </div>
        <div class="effect-site">
          <span>{{ position.warehouse }}</span>
          <strong>该地点总库存 {{ position.total + other }}，数量不变</strong>
        </div>
      </div>
    </template>
  </AdminFormDialog>
</template>
