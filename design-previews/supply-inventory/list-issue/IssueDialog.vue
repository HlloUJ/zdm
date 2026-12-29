<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { Textarea as TTextarea } from 'tdesign-vue-next'
import { ErrorTriangleFilledIcon, LocationIcon } from 'tdesign-icons-vue-next'
import { AdminFormDialog } from '@/components/foundation'
import { operationConfirmation } from '@/components/foundation/actions/confirmation'
import { buttonTheme } from '@/components/foundation/actions/buttonFunctions'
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
const attempted = ref(false)
const used = computed(() => sites.value.filter(site => subtotal(site) > 0))
const limit = computed(() => sites.value.reduce((sum, site) => sum + site.limit, 0))
const total = computed(() => used.value.reduce((sum, site) => sum + subtotal(site), 0))
const paid = computed(() => used.value.flatMap(site => site.lines)
  .reduce((sum, row) => sum + (row.stockType === own ? amount(row) : 0), 0))
const excess = computed(() => sites.value.some(hasExcess))
const missing = computed(() => sites.value.findIndex(needsQuantity))
const empty = computed(() => attempted.value && !total.value && missing.value < 0 && !excess.value)
const firstUsable = computed(() => current.value.lines.find(row => row.limit > 0))
function message(row: Source) {
  if (lineError(row)) return lineError(row)
  if (row !== firstUsable.value) return ''
  if (needsQuantity(current.value)) return '请至少填写一项出库数量'
  return empty.value ? '请至少填写一处出库数量' : ''
}
function sourceLabel(row: Source) {
  return [row.warehouse, purchaseLabel(row.stockType), row.provider].filter(Boolean).join(' · ')
}
// TDesign forwards fallthrough attributes to a wrapper. Name the native input like detail issue.
function nameInput(component: unknown, row: Source) {
  const input = (component as { inputRef?: HTMLInputElement } | null)?.inputRef
  if (!input) return
  input.inputMode = 'numeric'
  input.setAttribute('aria-label', sourceLabel(row) + '出库数量')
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
function fillLine(row: Source) {
  if (!row.limit) return
  row.quantity = String(row.limit)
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
    :confirmation="operationConfirmation('出库')" :confirm-btn="{ disabled: excess }" close-on-overlay-click
    width="min(1016px,94vw)" :dialog-style="{ display: 'flex', flexDirection: 'column', maxHeight: 'calc(100dvh - 96px)' }"
    dialog-class-name="split-dialog list-issue-dialog" form-layout="custom"
    @close="emit('close')" @confirm="submit">
    <section class="direct split-receipt list-issue">
      <header>
        <Product :p="product" details/>
        <div class="issue-totals">
          <div class="overall"><span>当前总库存</span><div><b>{{ count(product) }}</b>{{ product.unit }}</div></div>
          <div class="overall"><span>可出库</span><div><b data-issue-limit>{{ limit }}</b>{{ product.unit }}</div></div>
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
                <span v-if="subtotal(site)" class="option-amount" data-outgoing>−{{ subtotal(site) }}</span>
              </span>
              <span class="option-meta">
                <span>可出库 {{ site.limit }} {{ product.unit }}</span>
                <span v-if="hasExcess(site)" class="pending invalid"><ErrorTriangleFilledIcon/>数量超限</span>
                <span v-else-if="needsQuantity(site)" class="pending" :class="{ invalid: attempted }">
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

            <table class="issue-lines" :aria-label="current.name + '出库明细'">
              <colgroup><col/><col class="count-col"/><col class="locked-col"/><col class="entry-col"/></colgroup>
              <thead>
                <tr><th scope="col">购买状态 / 供货方</th><th scope="col">总库存</th><th scope="col">锁定库存</th><th scope="col">出库数量</th></tr>
              </thead>
              <tbody>
                <tr v-for="row of current.lines" :key="row.key" :data-source="row.key">
                  <td><SiteComposition :position="row" :data-part-of="row.warehouse"/></td>
                  <td><span class="compact-caption">总库存</span>{{ row.total }}</td>
                  <td><span class="compact-caption">锁定库存</span>{{ row.locked }}</td>
                  <td data-form-field :data-form-error="!!message(row)">
                    <div class="issue-control">
                      <div class="field-control" @input.capture="guardQuantity($event, row.quantity)">
                        <t-input v-model="row.quantity" :ref="field => nameInput(field, row)"
                          :disabled="!row.limit" clearable :name="'issue-' + row.key"
                          :placeholder="row.limit ? controlPlaceholder('出库数量') : '不可出库'"
                          :status="message(row) ? 'error' : undefined">
                          <template #suffix><span :id="'max-' + row.key" class="detail-secondary issue-max">/{{ row.limit }}（可出库数）</span></template>
                        </t-input>
                      </div>
                      <t-link :theme="buttonTheme('edit')" hover="color" href="#" :disabled="!row.limit"
                        :aria-label="'填入' + sourceLabel(row) + '全部可出库数量'" :aria-disabled="!row.limit"
                        @click.prevent="fillLine(row)">全部</t-link>
                    </div>
                    <div v-if="message(row)" :id="'error-' + row.key" role="alert" class="error">{{ message(row) }}</div>
                  </td>
                </tr>
              </tbody>
            </table>
            <label class="entry-field issue-note">
              <span>备注</span>
              <TTextarea v-model="current.note" :maxlength="200" :autosize="{ minRows: 2, maxRows: 4 }"
                name="site-note" :disabled="!current.limit" :aria-label="current.name + '备注'" placeholder="请输入备注"/>
            </label>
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
.issue-totals, .issue-control { display: flex; align-items: center; }
.issue-totals { gap: var(--td-comp-margin-xxl); flex: none; }
.entry-panel { container-type: inline-size; }
.issue-lines {
  table-layout: fixed;
  width: 100%;
  border-collapse: collapse;
  margin-top: var(--td-comp-margin-xxl);
}
.issue-lines .count-col { width: 12%; }
.issue-lines .locked-col { width: 16%; }
.issue-lines .entry-col { width: 254px; }
.issue-lines th, .issue-lines td {
  text-align: left;
  padding-inline: 0 var(--td-comp-paddingLR-m);
  border-bottom: 1px solid var(--rule);
  vertical-align: middle;
  overflow-wrap: anywhere;
}
.issue-lines :is(th, td):last-child { padding-right: 0; }
.issue-lines th {
  color: var(--muted);
  font: var(--td-font-body-medium);
  padding-block: 0 var(--td-comp-paddingTB-m);
}
.issue-lines td { padding-block: var(--td-comp-paddingTB-m); }
@container (min-width: 531px) {
  .issue-lines tr:has(.error) td:not(:last-child) { vertical-align: top; }
}
.issue-control { gap: var(--td-comp-margin-m); }
.issue-control .t-link, .issue-max { white-space: nowrap; }
.issue-control .t-link { flex: none; }
.issue-note { display: block; margin-top: var(--td-comp-margin-xxl); }
.compact-caption { display: none; }
@container (max-width: 580px) {
  .issue-lines, .issue-note { margin-top: var(--td-comp-margin-l); }
  .issue-lines td { padding-block: var(--td-comp-paddingTB-s); }
}
@container (max-width: 530px) {
  .issue-lines, .issue-lines tbody { display: block; }
  .issue-lines { border-top: 1px solid var(--rule); }
  .issue-lines colgroup, .issue-lines thead { display: none; }
  .issue-lines tr {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto auto;
    gap: var(--td-comp-margin-s) var(--td-comp-margin-l);
    align-items: center;
    padding-block: var(--td-comp-paddingTB-m);
    border-bottom: 1px solid var(--rule);
  }
  .issue-lines td { padding: 0; border: 0; }
  .issue-lines td:last-child { grid-column: 1 / -1; }
  .compact-caption { display: block; font: var(--small); color: var(--muted); }
}
@media (max-width: 640px) {
  .issue-totals { gap: var(--td-comp-margin-l); flex-wrap: wrap; }
  .list-issue header { flex-wrap: wrap; }
}
</style>
