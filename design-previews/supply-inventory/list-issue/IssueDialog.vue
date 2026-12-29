<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { Textarea as TTextarea } from 'tdesign-vue-next'
import { ArrowRightIcon, ErrorTriangleFilledIcon, LocationIcon } from 'tdesign-icons-vue-next'
import { AdminFormDialog } from '@/components/foundation'
import { operationConfirmation } from '@/components/foundation/actions/confirmation'
import { rejectFormSubmission } from '@/utils/submitValidation'
import { controlPlaceholder } from '@/utils/controlPlaceholder'
import { purchaseLabel } from '../simple/distribution'
import Product from '../simple/Product.vue'
import SiteComposition from '../simple/SiteComposition.vue'
import { guardQuantity } from '../simple/positiveQuantity'
import { count, own, type Change, type Sku } from '../simple/stock'
import { amount, hasExcess, issueSites, lineError, needsQuantity, saveIssues, subtotal,
  type Source } from './issue'

const props = defineProps<{ product: Sku; example: boolean }>()
const emit = defineEmits<{ close: []; done: [product: Sku, change: Change] }>()
const sites = ref(issueSites(props.product, props.example))
const first = sites.value.findIndex(site => site.limit > 0)
const mixed = sites.value.findIndex(site => site.lines.length > 1 && site.limit > 0)
const selected = ref(props.example && mixed >= 0 ? mixed : Math.max(0, first))
const current = computed(() => sites.value[selected.value])
const list = ref<HTMLElement>()
const panel = ref<HTMLElement>()
const inputVersion = ref<Record<string, number>>({})
const attempted = ref(false)
const used = computed(() => sites.value.filter(site => subtotal(site) > 0))
const base = computed(() => count(props.product))
const total = computed(() => used.value.reduce((sum, site) => sum + subtotal(site), 0))
const paid = computed(() => used.value.flatMap(site => site.lines)
  .reduce((sum, row) => sum + (row.stockType === own ? amount(row) : 0), 0))
const excess = computed(() => sites.value.some(hasExcess))
const showAfter = computed(() => total.value > 0 && !excess.value)
const missing = computed(() => sites.value.findIndex(needsQuantity))
const empty = computed(() => attempted.value && !total.value && missing.value < 0 && !excess.value)
const complete = import.meta.env.COMPLETE_INVENTORY
const confirmDisabled = computed(() => excess.value || (complete && (missing.value >= 0 || empty.value)))
const firstUsable = computed(() => current.value.lines.find(row => row.available > 0))
function message(row: Source) {
  const error = lineError(row)
  if (error) return error
  if (row !== firstUsable.value) return ''
  if (needsQuantity(current.value)) return '请至少填写一项出库数量'
  return empty.value ? '请至少填写一处出库数量' : ''
}
function quantityLabel(row: Source) {
  return current.value.lines.length === 1 ? '出库数量' : purchaseLabel(row.stockType) + '出库'
}
// TDesign forwards fallthrough attributes to a wrapper. Name the native input like detail issue.
async function nameInput(component: unknown, row: Source) {
  if (!component) return
  // Switching sites mounts a new TInput before its native inputRef is assigned.
  await nextTick()
  const input = (component as { inputRef?: HTMLInputElement } | null)?.inputRef
  if (!input) return
  input.id = 'issue-' + row.key
  input.inputMode = 'numeric'
  input.setAttribute('aria-label', [quantityLabel(row), row.warehouse, row.provider].filter(Boolean).join(' · '))
  input.setAttribute('aria-describedby', 'max-' + row.key + (message(row) ? ' error-' + row.key : ''))
  input.setAttribute('aria-invalid', String(!!message(row)))
}
function reveal(focus = false) {
  const button = list.value?.querySelector<HTMLButtonElement>('[aria-current="true"]')
  button?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  if (focus) button?.focus({ preventScroll: true })
}
watch(list, (element, _, cleanup) => {
  if (!element) return
  const observer = new ResizeObserver(() => reveal())
  observer.observe(element)
  cleanup(() => observer.disconnect())
}, { flush: 'post' })
async function select(index: number, keyboard = false) {
  if (!sites.value[index]) return
  selected.value = index
  await nextTick()
  if (panel.value) panel.value.scrollTop = 0
  reveal(keyboard)
}
// During composition TDesign keeps a local draft. Read it on bubble, after the
// control has recorded the digit. Updating Vue state in capture can erase it.
async function syncQuantity(event: Event, row: Source) {
  const input = event.target
  if (!(input instanceof HTMLInputElement) || input.disabled) return
  if (row.quantity !== input.value) row.quantity = input.value
  if (!lineError(row)) return
  await nextTick()
  if (document.activeElement === input)
    document.getElementById('error-' + row.key)?.scrollIntoView({ block: 'nearest' })
}
async function clearQuantity(row: Source) {
  // The clear icon resets v-model but an unfinished IME draft can survive in
  // TInput. Discard just this editor on an explicit clear, never on keystrokes.
  row.quantity = ''
  inputVersion.value[row.key] = (inputVersion.value[row.key] ?? 0) + 1
  await nextTick()
  panel.value?.querySelector<HTMLInputElement>(`[data-source="${row.key}"] input`)?.focus({ preventScroll: true })
}
let saved = false
async function submit() {
  if (saved) return
  attempted.value = true
  const problem = sites.value.findIndex(site => hasExcess(site) || needsQuantity(site))
  if (problem >= 0 || !total.value) {
    await select(problem >= 0 ? problem : current.value.limit ? selected.value : first)
    panel.value?.querySelector<HTMLInputElement>('[data-form-error="true"] input')?.focus()
    return rejectFormSubmission(panel.value)
  }
  const change = saveIssues(props.product, sites.value)
  if (!change) return rejectFormSubmission(panel.value)
  saved = true
  emit('done', props.product, change)
}
</script>

<template>
  <AdminFormDialog :visible="true" header="出库" :data="{ sites }" confirm-function="submit"
    :confirmation="operationConfirmation('出库')" :confirm-btn="{ disabled: confirmDisabled }" close-on-overlay-click
    width="min(1016px,94vw)" :dialog-style="{ display: 'flex', flexDirection: 'column', maxHeight: 'calc(100dvh - 96px)' }"
    dialog-class-name="split-dialog list-issue-dialog" form-layout="custom"
    @close="emit('close')" @confirm="submit">
    <section class="direct split-receipt list-issue">
      <header>
        <Product :p="product" details/>
        <div class="overall">
          <span>{{ showAfter ? '出库前后总库存' : '当前总库存' }}</span>
          <div>
            <b>{{ base }}</b>
            <template v-if="showAfter"><ArrowRightIcon/><b data-after>{{ base - total }}</b></template>
            {{ product.unit }}
          </div>
        </div>
      </header>

      <div class="split-workspace">
        <section class="site-browser" aria-label="存储地点">
          <div class="browser-heading">
            <h3>存储地点<span class="site-count">{{ sites.length }} 处</span></h3>
          </div>
          <div ref="list" class="site-options" role="group" aria-label="选择存储地点">
            <button v-for="(site, index) of sites" :key="site.name" type="button" class="site-option"
              :data-location="site.name" :aria-current="index === selected ? 'true' : undefined"
              @click="select(index)" @keydown.up.prevent="select(index - 1, true)"
              @keydown.down.prevent="select(index + 1, true)" @keydown.left.prevent="select(index - 1, true)"
              @keydown.right.prevent="select(index + 1, true)">
              <span class="option-main">
                <span class="option-title"><span :title="site.name">{{ site.name }}</span></span>
                <span v-if="subtotal(site)" class="option-amount" data-outgoing>-{{ subtotal(site) }}</span>
              </span>
              <span class="option-meta">
                <span>可出库 {{ site.limit }}</span>
                <span v-if="hasExcess(site)" class="pending invalid"><ErrorTriangleFilledIcon/>数量超限</span>
                <span v-else-if="needsQuantity(site)" class="pending" :class="{ invalid: attempted || complete }">
                  <ErrorTriangleFilledIcon/>待填出库数量
                </span>
              </span>
            </button>
          </div>
        </section>

        <section ref="panel" class="entry-panel" aria-label="地点出库信息">
          <div v-if="current" :key="current.name" :data-active-site="current.name">
            <div class="entry-heading">
              <div class="entry-identity">
                <div class="entry-name"><h3>{{ current.name }}</h3></div>
                <div class="site-address"><LocationIcon/><span>{{ current.address || '暂未登记地址' }}</span></div>
              </div>
              <div class="local-stock">
                <span>当前库存</span>
                <div class="stock"><span>{{ current.total }}</span>{{ product.unit }}</div>
              </div>
            </div>

            <div class="issue-stock">
              <table :aria-label="current.name + '库存明细'">
                <colgroup><col/><col span="3" class="stock-figure"/></colgroup>
                <thead>
                  <tr><th scope="col">购买状态 / 供货方</th><th scope="col">总库存</th><th scope="col">锁定库存</th><th scope="col">可售库存</th></tr>
                </thead>
                <tbody>
                  <tr v-for="row of current.lines" :key="row.key" :data-stock-row="row.key">
                    <th scope="row"><SiteComposition :position="row"/></th>
                    <td>{{ row.total }}</td>
                    <td>{{ row.locked }}</td>
                    <td :class="{ 'detail-zero': row.available <= 0 }">{{ row.available }}</td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div class="entry-fields" role="group" :aria-label="current.name + '出库数量和备注'">
              <div v-for="row of current.lines" :key="row.key" :data-source="row.key"
                class="entry-field issue-field" :class="{ 'issue-wide': current.lines.length === 1 }"
                data-form-field :data-form-error="!!message(row)">
                <label :for="'issue-' + row.key">{{ quantityLabel(row) }}</label>
                <div class="field-control" @input.capture="guardQuantity($event, row.quantity)"
                  @compositionend.capture="guardQuantity($event, row.quantity)" @input="syncQuantity($event, row)">
                  <t-input :key="inputVersion[row.key] ?? 0" v-model="row.quantity" :ref="field => nameInput(field, row)"
                    :disabled="row.available <= 0" clearable @clear="clearQuantity(row)" :name="'issue-' + row.key"
                    :placeholder="row.available > 0 ? controlPlaceholder('出库数量') : '不可出库'"
                    :status="message(row) ? 'error' : undefined">
                    <template #suffix>
                      <span :id="'max-' + row.key" class="detail-secondary issue-max">/{{ Math.max(0, row.available) }}（可出库数）</span>
                    </template>
                  </t-input>
                </div>
                <div v-if="message(row)" :id="'error-' + row.key" role="alert" class="error">{{ message(row) }}</div>
              </div>
              <label class="entry-field full-line issue-note">
                <span>备注</span>
                <TTextarea v-model="current.note" :maxlength="200" :autosize="{ minRows: 2, maxRows: 4 }"
                  name="site-note" :disabled="!current.limit" :aria-label="current.name + '备注'" placeholder="请输入备注"/>
              </label>
            </div>
          </div>
        </section>
      </div>
      <div class="batch">
        <span v-if="excess" class="detail-secondary">超限数量未计入合计</span>
        <div class="sums" data-summary aria-live="polite">
          <span>出库地点 <b data-count>{{ used.length }}</b> 处</span>
          <span>已购买 <b>{{ paid }}</b></span>
          <span>未购买 <b>{{ total - paid }}</b></span>
          <span>合计出库 <strong>{{ total }}</strong> {{ product.unit }}</span>
        </div>
      </div>
    </section>
  </AdminFormDialog>
</template>

<style scoped>
.entry-panel { container-type: inline-size; }
.issue-stock {
  margin-top: var(--td-comp-margin-l);
  padding: var(--td-comp-paddingTB-m) var(--td-comp-paddingLR-l);
  background: var(--td-bg-color-secondarycontainer);
  border-radius: var(--td-radius-default);
}
.issue-stock table { width: 100%; table-layout: fixed; border-collapse: collapse; }
.stock-figure { width: 19%; }
.issue-stock :is(th, td) { text-align: right; padding: 0; font: inherit; overflow-wrap: anywhere; }
.issue-stock th:first-child { text-align: left; padding-right: var(--td-comp-paddingLR-s); }
.issue-stock thead th { font: var(--small); color: var(--muted); }
.issue-stock tbody :is(th, td) { padding-top: var(--td-comp-paddingTB-s); }
.issue-stock td:last-child { font: var(--td-font-mark-medium); }
.list-issue .entry-fields { margin-top: var(--td-comp-margin-xl); row-gap: 28px; }
.issue-field { overflow-wrap: anywhere; align-self: end; }
.issue-wide { grid-column: 1 / -1; }
.issue-max { white-space: nowrap; }
@container (max-width: 580px) {
  .issue-stock { margin-top: var(--td-comp-margin-m); padding: var(--td-comp-paddingTB-s) var(--td-comp-paddingLR-m); }
  .list-issue .entry-fields { column-gap: var(--td-comp-margin-l); margin-top: var(--td-comp-margin-l); }
}
@container (max-width: 520px) {
  .list-issue .entry-fields { grid-template-columns: minmax(0, 1fr); }
  .stock-figure { width: 21%; }
}
@container (max-width: 380px) {
  .stock-figure { width: 22%; }
  .issue-stock thead th:first-child { white-space: normal; }
  .issue-stock .purchase-info :deep(.detail-secondary) { display: block; }
  .issue-stock .purchase-info :deep(.provider-separator) { display: none; }
}
</style>
