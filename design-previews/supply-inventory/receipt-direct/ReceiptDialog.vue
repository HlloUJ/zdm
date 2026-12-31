<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { Textarea as TTextarea } from 'tdesign-vue-next'
import { AddIcon, ArrowRightIcon, ErrorTriangleFilledIcon, LocationIcon, MinusCircleIcon } from 'tdesign-icons-vue-next'
import { AdminFormDialog } from '@/components/foundation'
import DecimalInput from '@/components/DecimalInput.vue'
import Product from '../simple/Product.vue'
import NewSite from '../simple/inbound/NewSite.vue'
import OrganisationSelect from '../receipt/OrganisationSelect.vue'
import { lookup } from '../receipt/locations'
import type { Sku } from '../simple/stock'
import type { Destination, Inbound } from '../simple/receive'
import type { ReceiptRow } from '../simple/receiptBatch'
import { fields, fill, increase, invalid, quantity, useDirectReceipt } from './draft'

const props = defineProps<{ variant: string; sample?: string; product: Sku }>()
const emit = defineEmits<{ close: []; save: [entries: Inbound[]] }>()
const v = props.variant
const parallel = v === '11', last = v === '12', expand = v === '13', floating = v === '14', split = v === '15'
const width = parallel ? 978 : last ? 1140 : expand ? 984 : floating ? 876 : 1056
const { rows, active, notes, used, paid, unpaid, base, sum, overflow, issue, add, discard, receipts } =
  useDirectReceipt(props.product, props.sample === 'mixed')
const exampleAddress = ref(props.sample === 'address')
const adding = ref(exampleAddress.value || !rows.value.length)
const attempted = ref(false)
const list = ref<HTMLElement>()
const opened = ref<number[]>([])
const popup = ref<number>()
const message = computed(() => overflow.value ? '数量过大，请核对后再填写' :
  attempted.value && !used.value.length && !issue.value ? '请至少填写一处入库数量' : '')
const hasNote = (row: ReceiptRow) => !!notes[row.id]?.trim()
const showEditor = (row: ReceiptRow) => last || opened.value.includes(row.id) || (expand && increase(row) > 0)
const after = (row: ReceiptRow) => increase(row) > 0 && !overflow.value
const autosize = { minRows: 1, maxRows: 4 }

async function reveal(id: number, selector?: string) {
  await nextTick()
  const row = list.value?.querySelector<HTMLElement>('[data-site-id="' + id + '"]')
  row?.scrollIntoView({block: 'nearest'})
  if (selector) row?.querySelector<HTMLElement>(selector)?.focus({preventScroll: true})
}
function toggleNote(row: ReceiptRow) {
  if (opened.value.includes(row.id)) {
    opened.value = opened.value.filter(id => id !== row.id)
    reveal(row.id, '[data-toggle-note]')
  } else {
    opened.value.push(row.id)
    reveal(row.id, 'textarea')
  }
}
function changePopup(row: ReceiptRow, open: boolean) {
  if (open) popup.value = row.id
  else if (popup.value === row.id) popup.value = undefined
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
    :width="'min('+width+'px,94vw)'" :dialog-style="{display:'flex',flexDirection:'column',maxHeight:'calc(100vh - 52px)'}"
    dialog-class-name="receipt-dialog direct-dialog" form-layout="custom" :label-width="64"
    @close="emit('close')" @confirm="submit">
    <section class="direct" :data-layout="v">
      <header>
        <Product :p="product" details/>
        <div class="overall">
          <span>{{ sum && !overflow ? '入库前后总库存' : '当前总库存' }}</span>
          <div><b>{{base}}</b><template v-if="sum && !overflow"><ArrowRightIcon/><b data-after>{{base+sum}}</b></template>{{product.unit}}</div>
        </div>
      </header>

      <div ref="list" class="receipt-table">
        <div v-if="!split" class="grid titles" aria-hidden="true">
          <span class="location">存储地点</span>
          <span v-if="parallel || expand" class="stock">{{parallel?'库存前后':'地点库存'}}</span>
          <span v-for="field in fields" :key="field.key" :class="field.key">{{field.label}}</span>
          <span v-if="last" class="note">备注</span>
        </div>
        <div v-for="row in rows" :key="row.id" class="grid site-row" :data-site-id="row.id" :data-location="row.name"
          role="group" :aria-label="row.name">
          <div class="location">
            <div class="site-title">
              <span>{{row.name}}</span>
              <template v-if="row.added">
                <span class="new">新增</span>
                <t-link data-remove-site theme="default" :aria-label="'移除'+row.name" href="#" @click.prevent="remove(row)">
                  <MinusCircleIcon/>
                </t-link>
              </template>
              <t-link v-if="parallel" data-toggle-note theme="primary" href="#" :aria-expanded="showEditor(row)"
                @click.prevent="toggleNote(row)">{{showEditor(row)?'收起备注':hasNote(row)?'编辑备注':'添加备注'}}</t-link>
              <t-popup v-if="floating" trigger="click" placement="bottom-left" :visible="popup===row.id" :destroy-on-close="true"
                @visible-change="changePopup(row,$event)">
                <t-link theme="primary" href="#" data-toggle-note @click.prevent>{{hasNote(row)?'查看备注':'添加备注'}}</t-link>
                <template #content>
                  <section class="note-popup" :data-notes-for="row.name">
                    <strong>{{row.name}} · 备注</strong>
                    <TTextarea v-model="notes[row.id]" :maxlength="200" :autosize="{minRows:3,maxRows:6}" :aria-label="row.name+'备注'" placeholder="请输入备注"/>
                    <div><t-button theme="primary" @click="changePopup(row,false)">完成</t-button></div>
                  </section>
                </template>
              </t-popup>
            </div>
            <div class="site-address"><LocationIcon/>{{row.address}}</div>
            <div v-if="parallel && hasNote(row) && !showEditor(row)" class="saved-note">备注：{{notes[row.id]}}</div>
          </div>

          <div class="stock" :aria-label="row.name+'库存'">
            <span class="stock-label">{{split?'当前库存':expand?'当前':'库存'}}</span>
            <span data-current>{{row.total}}</span>
            <template v-if="after(row)">
              <span v-if="split || expand" class="stock-caption">入库后</span><ArrowRightIcon v-else/>
              <b data-site-after>{{row.total+increase(row)}}</b>
            </template>
          </div>

          <div v-for="field in fields" :key="field.key" :class="field.key" :data-qty="field.key">
            <span class="field-label">{{field.label}}</span>
            <div class="field-control">
              <DecimalInput :model-value="row[field.key].quantity" plain :decimal-places="0" clearable placeholder="请输入数量"
                :input-props="{inputmode:'numeric','aria-label':row.name+field.label+'数量'}" :aria-label="row.name+field.label+'数量'"
                :status="invalid(row[field.key])?'error':undefined" @update:model-value="fill(row,field.key,$event)"/>
              <div v-if="invalid(row[field.key])" class="error" role="alert">请输入正整数</div>
            </div>
          </div>

          <div v-if="quantity(row.unpaid)" class="supplier">
            <span>供货方</span>
            <div class="field-control">
              <OrganisationSelect title="供货方" data-provider v-model="row.provider" :status="attempted&&!lookup(row.provider)?'error':undefined"/>
              <div v-if="attempted && !lookup(row.provider)" role="alert" class="error">请选择供货方</div>
            </div>
          </div>

          <div v-if="showEditor(row)" class="note" :class="{'no-supplier':!quantity(row.unpaid)}">
            <span class="note-label">备注</span>
            <TTextarea v-model="notes[row.id]" :maxlength="200" :autosize="autosize" :aria-label="row.name+'备注'" placeholder="请输入备注"/>
            <t-link v-if="split || (expand && !increase(row))" theme="primary" href="#" data-toggle-note @click.prevent="toggleNote(row)">收起</t-link>
          </div>
          <div v-else-if="split || (expand && hasNote(row))" class="note summary-note">
            <span v-if="hasNote(row)" class="saved-note">备注：{{notes[row.id]}}</span>
            <t-link theme="primary" href="#" data-toggle-note @click.prevent="toggleNote(row)">{{hasNote(row)?'编辑备注':'添加备注'}}</t-link>
          </div>
        </div>
      </div>
      <div class="batch">
        <t-link theme="primary" data-add-site href="#" @click.prevent="popup=undefined; adding=true"><AddIcon/>新增地点</t-link>
        <div class="sums" data-summary aria-live="polite">
          <span>入库地点 <b data-count>{{used.length}}</b> 处</span>
          <span>已购买 <b>{{paid}}</b></span>
          <span>未购买 <b>{{unpaid}}</b></span>
          <span>合计入库 <strong>{{sum}}</strong> {{product.unit}}</span>
        </div>
      </div>
      <div v-if="message" class="error" role="alert">{{message}}</div>
      <div v-if="unpaid" class="notice"><ErrorTriangleFilledIcon/>请确认供货方已将未购买的商品单独预留给装点猫，不再销售给其他客户。</div>
    </section>
  </AdminFormDialog>
</template>
