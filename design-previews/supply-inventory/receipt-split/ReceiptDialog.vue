<script setup lang="ts">
import { computed, inject, nextTick, ref, watch } from 'vue'
import { Tag as TTag, Textarea as TTextarea } from 'tdesign-vue-next'
import { AddIcon, ArrowRightIcon, DeleteIcon, ErrorTriangleFilledIcon, LocationIcon } from 'tdesign-icons-vue-next'
import { AdminFormDialog } from '@/components/foundation'
import DecimalInput from '@/components/DecimalInput.vue'
import { rejectFormSubmission } from '@/utils/submitValidation'
import Product from '../simple/Product.vue'
import NewSite from '../simple/inbound/NewSite.vue'
import OrganisationSelect from '../receipt/OrganisationSelect.vue'
import { lookup } from '../receipt/locations'
import type { Sku } from '../simple/stock'
import { siteName, type Destination, type Inbound } from '../simple/receive'
import { receiptPickerKey, type ReceiptPickerScope } from './registry'
import type { ReceiptRow } from '../simple/receiptBatch'
import { fields, fill, increase, invalid, quantity, useDirectReceipt } from '../receipt-direct/draft'

const props = defineProps<{ sample: string; product: Sku }>()
const emit = defineEmits<{ close: []; save: [entries: Inbound[]] }>()
const { rows, active, notes, used, paid, unpaid, base, sum, overflow, add, discard, receipts } =
  useDirectReceipt(props.product, ['mixed', 'many'].includes(props.sample))
if (props.sample === 'many') {
  // The long list adds stock locations, not additional incoming goods.
  for (const row of rows.value) {
    if (!row.added && !['装点猫中心仓', '福建石材厂仓库'].includes(row.name)) fill(row, 'paid', undefined)
  }
}
const SitePicker = inject(receiptPickerKey, null)
const receiptScope: ReceiptPickerScope = {
  conflict(target) {
    const name = siteName(props.product, target)
    return rows.value.some(row => row.name === name) ? '此地点已在入库单中' : ''
  },
}
const exampleAddress = ref(props.sample === 'address')
const adding = ref(exampleAddress.value || !rows.value.length)
const attempted = ref(false)
const list = ref<HTMLElement>()
const panel = ref<HTMLElement>()
// Sort only the preview list. The shared batch keeps its original data order.
const locations = computed(() => [
  ...rows.value.filter(row => row.added).reverse(),
  ...rows.value.filter(row => !row.added),
])
const current = computed(() => rows.value.find(row => row.id === active.value))
const needsProvider = (row: ReceiptRow) => quantity(row.unpaid) > 0 && !lookup(row.provider)
// Empty quantities with a note must be caught before receipts() skips unused sites.
function needsQuantity(row: ReceiptRow) {
  return !!notes[row.id]?.trim() && fields.every(({key}) => {
    const value = row[key].quantity
    return value == null || value === ''
  })
}
function problem(row: ReceiptRow, checkProvider = true) {
  if (needsQuantity(row)) return '待填入库数量'
  if (invalid(row.paid) || invalid(row.unpaid)) return '请核对数量'
  if (checkProvider && needsProvider(row)) return '待选供应商'
  return ''
}
const firstProblem = computed(() => locations.value.find(row => problem(row)))
const quantityError = computed(() => {
  const row = current.value
  if (!row) return ''
  if (needsQuantity(row)) return '请至少填写一项入库数量'
  if (overflow.value && increase(row)) return '数量过大，请核对后再填写'
  if (attempted.value && !used.value.length && !firstProblem.value) return '请至少填写一处入库数量'
  return ''
})

// A missing supplier is a reminder until the first save attempt. Check every location.
const complete = import.meta.env.COMPLETE_INVENTORY
const hasSiteError = (row: ReceiptRow) => complete
  ? !!problem(row, attempted.value)
  : attempted.value || invalid(row.paid) || invalid(row.unpaid)
const saveDisabled = computed(() => complete && (
  overflow.value || (attempted.value && !used.value.length) ||
  locations.value.some(hasSiteError)
))

function activeButton() {
  return list.value?.querySelector<HTMLButtonElement>('[aria-current="true"]')
}
function revealSite() {
  activeButton()?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
}
watch(current, () => {
  if (panel.value) panel.value.scrollTop = 0
  revealSite()
}, { flush: 'post' })
watch(list, (element, _, cleanup) => {
  if (!element) return
  const observer = new ResizeObserver(revealSite)
  observer.observe(element)
  cleanup(() => observer.disconnect())
}, { flush: 'post' })

async function select(row: ReceiptRow, target = '') {
  active.value = row.id
  await nextTick()
  if (target) panel.value?.querySelector<HTMLInputElement>(target)?.focus()
}
function move(event: KeyboardEvent, row: ReceiptRow) {
  const index = locations.value.indexOf(row)
  const next = locations.value[index + (event.key === 'ArrowDown' ? 1 : -1)]
  if (next) select(next).then(() => activeButton()?.focus())
}
function finishAdd(destinations: Destination | Destination[]) {
  // Append in click order so the newest place is selected and shown at the top.
  for (const destination of Array.isArray(destinations) ? destinations : [destinations]) add(destination)
  adding.value = false
  exampleAddress.value = false
  attempted.value = false
  nextTick(() => panel.value?.querySelector<HTMLInputElement>('[data-qty=paid] input')?.focus())
}
function closeAdd() {
  if (!rows.value.length) return emit('close')
  adding.value = false
  exampleAddress.value = false
}
function remove(row: ReceiptRow) {
  if (!row.added) return
  const index = locations.value.indexOf(row)
  discard(row)
  if (!rows.value.length) adding.value = true
  else {
    active.value = locations.value[Math.min(index, locations.value.length - 1)].id
    nextTick(() => activeButton()?.focus())
  }
}
async function submit() {
  attempted.value = true
  const problemSite = firstProblem.value
  if (!problemSite) {
    const entries = receipts()
    if (entries.length) return emit('save', entries)
  }
  const target = problemSite ?? (overflow.value ? locations.value.find(row => increase(row)) : current.value)
  if (!target) return
  const selector = invalid(target.paid) ? '[data-qty=paid]' : invalid(target.unpaid) ? '[data-qty=unpaid]' :
    needsProvider(target) ? '[data-provider]' : '[data-qty=paid]'
  await select(target, selector + ' input')
  revealSite()
  return rejectFormSubmission(panel.value)
}
</script>

<template>
  <SitePicker v-if="adding && SitePicker" :receipt="receiptScope" @add="finishAdd" @close="closeAdd"/>
  <NewSite v-else-if="adding" :product="product" :rows="rows" :example="exampleAddress" @add="finishAdd" @close="closeAdd"/>
  <AdminFormDialog v-else :visible="true" header="入库" :data="notes" confirm-function="save"
    :confirmation="{kind:'form',mode:'edit'}" :confirm-btn="{disabled:saveDisabled}" close-on-overlay-click
    width="min(1016px,94vw)" :dialog-style="{display:'flex',flexDirection:'column',maxHeight:'calc(100dvh - 96px)'}"
    dialog-class-name="receipt-dialog split-dialog" form-layout="custom"
    @close="emit('close')" @confirm="submit">
    <section class="direct split-receipt">
      <header>
        <Product :p="product" details/>
        <div class="overall">
          <span>{{ sum && !overflow ? '入库前后总库存' : '当前总库存' }}</span>
          <div><b>{{ base }}</b><template v-if="sum && !overflow"><ArrowRightIcon/><b data-after>{{ base + sum }}</b></template>{{ product.unit }}</div>
        </div>
      </header>

      <div class="split-workspace">
        <section class="site-browser" aria-label="存储地点">
          <div class="browser-heading">
            <h3>存储地点<span class="site-count">{{ rows.length }} 处</span></h3>
            <t-link theme="primary" hover="color" data-add-site href="#" @click.prevent="adding = true">
              <template #prefix-icon><AddIcon/></template>{{ SitePicker ? '添加存储地点' : '新增地点' }}
            </t-link>
          </div>
          <div ref="list" class="site-options" role="group" aria-label="选择存储地点">
            <button v-for="row in locations" :key="row.id" type="button" class="site-option"
              :data-location="row.name" :aria-current="active === row.id ? 'true' : undefined"
              @click="select(row)" @keydown.down.prevent="move($event, row)" @keydown.up.prevent="move($event, row)">
              <span class="option-main">
                <span class="option-title">
                  <span :title="row.name">{{ row.name }}</span>
                  <TTag v-if="row.added" theme="primary" variant="light" size="small" data-new-site>新增</TTag>
                </span>
                <span v-if="increase(row)" class="option-amount" data-increase>+{{ increase(row) }}</span>
              </span>
              <span class="option-meta">
                <span>当前库存 {{ row.total }}</span>
                <span v-if="problem(row)" class="pending" :class="{invalid: hasSiteError(row)}">
                  <ErrorTriangleFilledIcon/>{{ problem(row) }}
                </span>
              </span>
            </button>
          </div>
        </section>

        <section ref="panel" class="entry-panel" aria-label="地点入库信息">
          <div v-if="current" :key="current.id" :data-active-site="current.name">
            <div class="entry-heading">
              <div class="entry-identity">
                <div class="entry-name">
                  <h3>{{ current.name }}</h3>
                  <t-tooltip v-if="current.added" content="删除地点" placement="top" :destroy-on-close="true">
                    <t-button theme="danger" variant="text" type="button" shape="square" size="small"
                      data-remove-site :aria-label="'删除地点 '+current.name" @click="remove(current)">
                      <template #icon><DeleteIcon/></template>
                    </t-button>
                  </t-tooltip>
                </div>
                <div class="site-address"><LocationIcon/><span>{{ current.address || '暂未登记地址' }}</span></div>
              </div>
              <div class="local-stock">
                <span>{{ increase(current) && !overflow ? '入库前后库存' : '当前库存' }}</span>
                <div class="stock">
                  <span>{{ current.total }}</span>
                  <template v-if="increase(current) && !overflow"><ArrowRightIcon/><b data-site-after>{{ current.total + increase(current) }}</b></template>
                  {{ product.unit }}
                </div>
              </div>
            </div>
            <div class="entry-fields">
              <label v-for="field in fields" :key="field.key" :data-qty="field.key" class="entry-field" data-form-field>
                <span>{{ field.label }}</span>
                <DecimalInput :model-value="current[field.key].quantity" plain :decimal-places="0" clearable
                  placeholder="入库数"
                  :name="field.key" :aria-label="current.name+field.label+'数量'"
                  :status="quantityError || invalid(current[field.key]) ? 'error' : undefined"
                  @update:model-value="fill(current,field.key,$event)"/>
                <span v-if="invalid(current[field.key])" class="error" role="alert">请输入正整数</span>
                <span v-else-if="field.key === 'paid' && quantityError" class="error" role="alert">{{ quantityError }}</span>
              </label>
              <div v-if="quantity(current.unpaid)" class="entry-field full-line" data-form-field
                :data-form-error="attempted && needsProvider(current)">
                <span id="provider-label">供应商</span>
                <div class="provider-control">
                  <OrganisationSelect title="供货方" data-provider v-model="current.provider"
                    placeholder="请选择供应商" :aria-label="current.name+'供应商'"
                    :status="attempted && needsProvider(current) ? 'error' : undefined"/>
                  <div class="provider-feedback">
                    <span v-if="attempted && needsProvider(current)" class="error" role="alert">请选择供应商</span>
                    <div class="notice">
                      <ErrorTriangleFilledIcon/>请确认供货方已将未购买的商品单独预留给装点猫，不再销售给其他客户。
                    </div>
                  </div>
                </div>
              </div>
              <label class="entry-field full-line">
                <span>备注</span>
                <TTextarea v-model="notes[current.id]" :maxlength="200" :autosize="{minRows: 2, maxRows: 4}"
                  name="site-note" :aria-label="current.name+'备注'" placeholder="请输入备注"/>
              </label>
            </div>
          </div>
        </section>
      </div>
      <div class="batch">
        <div class="sums" data-summary aria-live="polite">
          <span>入库地点 <b data-count>{{ used.length }}</b> 处</span>
          <span>已购买 <b>{{ paid }}</b></span>
          <span>未购买 <b>{{ unpaid }}</b></span>
          <span>合计入库 <strong>{{ sum }}</strong> {{ product.unit }}</span>
        </div>
      </div>
    </section>
  </AdminFormDialog>
</template>
