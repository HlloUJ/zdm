<script setup lang="ts">
import { computed, nextTick, reactive, ref } from 'vue'
import { Tag as TTag, Textarea as TTextarea } from 'tdesign-vue-next'
import { AddIcon, ArrowRightIcon, DeleteIcon, ErrorTriangleFilledIcon, LocationIcon } from 'tdesign-icons-vue-next'
import { AdminFormDialog } from '@/components/foundation'
import DecimalInput from '@/components/DecimalInput.vue'
import Product from '../simple/Product.vue'
import NewSite from '../simple/inbound/NewSite.vue'
import OrganisationSelect from '../receipt/OrganisationSelect.vue'
import { lookup } from '../receipt/locations'
import type { Sku } from '../simple/stock'
import type { Destination, Inbound } from '../simple/receive'
import type { ReceiptRow } from '../simple/receiptBatch'
import { fields, fill, increase, invalid, quantity, useDirectReceipt } from '../receipt-direct/draft'
import SiteNote from './SiteNote.vue'

const props = defineProps<{ sample?: string; product: Sku }>()
const emit = defineEmits<{ close: []; save: [entries: Inbound[]] }>()
const { rows, active, notes, used, paid, unpaid, base, sum, overflow, issue, add, discard, receipts } =
  useDirectReceipt(props.product, props.sample === 'mixed')
const exampleAddress = ref(props.sample === 'address')
const adding = ref(exampleAddress.value || !rows.value.length)
const attempted = ref(false)
const list = ref<HTMLElement>()
const previous = reactive<Record<number, string>>({})
const message = computed(() => overflow.value ? '数量过大，请核对后再填写' :
  attempted.value && !used.value.length && !issue.value ? '请至少填写一处入库数量' : '')
const hasNote = (row: ReceiptRow) => !!notes[row.id]?.trim()
const showEditor = (row: ReceiptRow) => row.id in previous
const after = (row: ReceiptRow) => increase(row) > 0 && !overflow.value
const autosize = { minRows: 1, maxRows: 4 }

async function reveal(id: number, selector: string) {
  await nextTick()
  if (!list.value) return
  const row = list.value.querySelector<HTMLElement>('[data-site-id="' + id + '"]')
  const target = row?.querySelector<HTMLElement>(selector)
  const error = target?.closest('.field-control')?.querySelector('.error')
  if (target && error) {
    // A clipped note or reminder shouldn't move an already visible input.
    const viewport = list.value.getBoundingClientRect()
    if (target.getBoundingClientRect().top < viewport.top || error.getBoundingClientRect().bottom > viewport.bottom) {
      target.scrollIntoView({block: 'center'})
    }
  } else {
    row?.scrollIntoView({block: 'nearest'})
  }
  target?.focus({preventScroll: true})
}
function beginNote(row: ReceiptRow) {
  previous[row.id] = notes[row.id] ?? ''
  reveal(row.id, 'textarea')
}
function finishNote(row: ReceiptRow, cancel = false) {
  if (cancel) notes[row.id] = previous[row.id]
  delete previous[row.id]
  reveal(row.id, '[data-toggle-note]')
}
function deleteNote(row: ReceiptRow) {
  delete notes[row.id]
  reveal(row.id, '[data-toggle-note]')
}
function finishAdd(destination: Destination) {
  add(destination)
  adding.value = false
  exampleAddress.value = false
  attempted.value = false
  if (active.value) reveal(active.value, '[data-qty=paid] input')
}
function closeAdd() {
  if (!rows.value.length) return emit('close')
  adding.value = false
  exampleAddress.value = false
}
function remove(row: ReceiptRow) {
  delete previous[row.id]
  discard(row)
  if (!rows.value.length) adding.value = true
}
function submit() {
  attempted.value = true
  const entries = receipts()
  if (entries.length) return emit('save', entries)
  if (issue.value) reveal(issue.value.id, '.t-is-error input, [data-provider] input')
  else list.value?.querySelector<HTMLElement>('[data-qty=paid] input')?.focus()
}
</script>
<template>
  <NewSite v-if="adding" :product="product" :rows="rows" :example="exampleAddress" @add="finishAdd" @close="closeAdd"/>
  <AdminFormDialog v-else :visible="true" header="入库" :data="notes" confirm-function="save"
    :confirmation="{kind:'form',mode:'edit'}" close-on-overlay-click
    width="min(1118px,94vw)" :dialog-style="{display:'flex',flexDirection:'column',maxHeight:'calc(100dvh - 96px)'}"
    dialog-class-name="receipt-dialog direct-dialog" form-layout="custom" :label-width="64"
    @close="emit('close')" @confirm="submit">
    <section class="direct receipt-table" data-layout="11">
      <div class="receipt-heading">
        <header>
          <Product :p="product" details/>
          <div class="overall">
            <span>{{ sum && !overflow ? '入库前后总库存' : '当前总库存' }}</span>
            <div><b>{{base}}</b><template v-if="sum && !overflow"><ArrowRightIcon/><b data-after>{{base+sum}}</b></template>{{product.unit}}</div>
          </div>
        </header>
        <div class="grid titles" aria-hidden="true">
          <span class="location">存储地点</span>
          <span class="stock">库存前后</span>
          <span v-for="field in fields" :key="field.key" :class="field.key">{{field.label}}</span>
          <span class="vendor">供应商</span>
        </div>
      </div>
      <div ref="list" class="site-rows" role="region" aria-label="存储地点">
        <div v-for="row in rows" :key="row.id" class="grid site-row" :data-site-id="row.id" :data-location="row.name"
          role="group" :aria-label="row.name">
          <div class="location">
            <div class="site-title">
              <span class="warehouse-name">{{row.name}}</span>
              <TTag v-if="row.added" theme="primary" variant="light" size="small" data-new-site>新增</TTag>
            </div>
            <div class="site-address"><LocationIcon/>{{row.address}}</div>
          </div>

          <template v-if="!showEditor(row)">
            <SiteNote v-if="hasNote(row)" :text="notes[row.id]" :name="row.name"
              @edit="beginNote(row)" @remove="deleteNote(row)"/>
            <t-link v-else class="add-note" theme="default" size="small" hover="color" href="#" data-toggle-note :aria-label="'添加'+row.name+'的备注'"
              @click.prevent="beginNote(row)">添加备注</t-link>
          </template>

          <div class="stock" :aria-label="row.name+'库存'">
            <span class="stock-label">库存</span>
            <span data-current>{{row.total}}</span>
            <template v-if="after(row)">
              <ArrowRightIcon/>
              <b data-site-after>{{row.total+increase(row)}}</b>
            </template>
          </div>

          <div v-for="field in fields" :key="field.key" :class="field.key" :data-qty="field.key">
            <span class="field-label">{{field.label}}</span>
            <div class="field-control">
              <DecimalInput :model-value="row[field.key].quantity" plain :decimal-places="0" clearable placeholder="入库数"
                :input-props="{inputmode:'numeric','aria-label':row.name+field.label+'数量'}" :aria-label="row.name+field.label+'数量'"
                :status="invalid(row[field.key])?'error':undefined" @update:model-value="fill(row,field.key,$event)"/>
              <div v-if="invalid(row[field.key])" class="error" role="alert">请输入正整数</div>
            </div>
          </div>

          <div class="vendor">
            <span class="field-label">供应商</span>
            <div v-if="quantity(row.unpaid)" class="field-control">
              <OrganisationSelect title="供货方" data-provider v-model="row.provider"
                placeholder="请选择供应商" :aria-label="row.name+'供应商'"
                :status="attempted&&!lookup(row.provider)?'error':undefined"/>
              <div v-if="attempted && !lookup(row.provider)" role="alert" class="error">请选择供应商</div>
            </div>
            <span v-else class="vendor-empty">-</span>
          </div>
          <div v-if="row.added" class="site-remove">
            <t-tooltip content="删除地点" placement="top" :destroy-on-close="true">
              <t-button theme="danger" variant="text" type="button" shape="square"
                data-remove-site :aria-label="'删除地点 '+row.name" @click="remove(row)">
                <template #icon><DeleteIcon/></template>
              </t-button>
            </t-tooltip>
          </div>

          <div v-if="showEditor(row)" class="note" :class="{'no-supplier':!quantity(row.unpaid)}">
            <span class="note-label">备注</span>
            <TTextarea v-model="notes[row.id]" :maxlength="200" :autosize="autosize" :aria-label="row.name+'备注'" placeholder="请输入备注"/>
            <div class="note-actions">
              <t-button type="button" size="small" theme="default" data-cancel-note @click="finishNote(row,true)">取消</t-button>
              <t-button type="button" size="small" theme="primary" data-finish-note @click="finishNote(row)">完成</t-button>
            </div>
          </div>
          <div v-if="quantity(row.unpaid)" class="notice">
            <ErrorTriangleFilledIcon/>请确认供货方已将未购买的商品单独预留给装点猫，不再销售给其他客户。
          </div>
        </div>
      </div>
      <div class="batch">
        <t-link theme="primary" data-add-site href="#" @click.prevent="adding=true"><AddIcon/>新增地点</t-link>
        <div class="sums" data-summary aria-live="polite">
          <span>入库地点 <b data-count>{{used.length}}</b> 处</span>
          <span>已购买 <b>{{paid}}</b></span>
          <span>未购买 <b>{{unpaid}}</b></span>
          <span>合计入库 <strong>{{sum}}</strong> {{product.unit}}</span>
        </div>
      </div>
      <div v-if="message" class="error" role="alert">{{message}}</div>
    </section>
  </AdminFormDialog>
</template>
