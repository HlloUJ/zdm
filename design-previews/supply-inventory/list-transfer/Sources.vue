<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { Checkbox as TCheckbox } from 'tdesign-vue-next'
import { AddIcon, ArrowRightIcon, DeleteIcon, LocationIcon } from 'tdesign-icons-vue-next'
import { own, external } from '../simple/stock'
import SiteComposition from '../simple/SiteComposition.vue'
import Quantity from './Quantity.vue'
import { useBatch, plan, subtotal, over, type Source } from './draft'

const b = useBatch()
const list = ref<HTMLElement>()
const site = computed(() => b.active)
const unit = b.product.unit
const addOptions = computed(() => b.sites.filter(s => !s.selected && s.limit && !b.blocked(s))
  .map(s => ({ label: s.name, value: s.name, limit: s.limit })))
const reason = (s: Source) => b.blocked(s) ? '已选为调入地点' : s.limit ? '' : '暂无可调拨库存'
function select(id: number, focus = false) {
  const next = b.sites[id]
  if (!next) return
  b.active = next
  const btn = list.value?.querySelectorAll('button')[id]
  btn?.scrollIntoView({ block:'nearest', inline:'nearest' })
  if (focus) btn?.focus({ preventScroll: true })
}
async function add(value: string) {
  const source = b.sites.find(s => s.name === value)
  if (!source) return
  b.toggle(source, true)
  await nextTick()
  b.panel?.querySelector<HTMLInputElement>('[data-added="' + source.id + '"] input:not(:disabled)')?.focus()
}
</script>

<template>
  <section v-if="plan === '01'" class="split-workspace move-split" aria-label="选择调出地点">
    <section class="site-browser">
      <div class="browser-heading"><h3>调出地点<span class="site-count">{{ b.sites.length }} 处</span></h3></div>
      <div class="site-options" ref="list">
        <button type="button" class="site-option" v-for="s in b.sites" :key="s.id" :data-origin="s.name"
          :aria-current="site.id === s.id ? 'true' : undefined" @click="select(s.id)"
          @keydown.up.prevent="select(s.id - 1, true)" @keydown.down.prevent="select(s.id + 1, true)"
          @keydown.left.prevent="select(s.id - 1, true)" @keydown.right.prevent="select(s.id + 1, true)">
          <span class="option-main">
            <span class="option-title"><span :title="s.name">{{ s.name }}</span></span>
            <span class="option-amount" v-if="subtotal(s)">-{{ subtotal(s) }}</span>
          </span>
          <span class="option-meta">
            <span>{{ reason(s) || '可调拨 ' + s.limit + ' ' + unit }}</span>
            <span v-if="over(s)" class="pending invalid">数量超限</span>
          </span>
        </button>
      </div>
    </section>
    <section :key="site.id" class="entry-panel" :data-active-site="site.name">
      <div class="entry-heading">
        <div class="entry-identity">
          <h3>{{ site.name }}</h3>
          <div class="site-address"><LocationIcon/><span>{{ site.address || '暂未登记地址' }}</span></div>
        </div>
        <div class="local-stock">
          <span>{{ subtotal(site) && !over(site) ? '调出前后库存' : '当前库存' }}</span>
          <div class="stock"><span>{{ site.total }}</span>
            <template v-if="subtotal(site) && !over(site)"><ArrowRightIcon/><b>{{ site.total - subtotal(site) }}</b></template>
            {{ unit }}
          </div>
        </div>
      </div>
      <div class="move-readonly">
        <table :aria-label="site.name + '库存明细'">
          <thead><tr><th>购买状态 / 供货方</th><th>总库存</th><th>锁定库存</th><th>可售库存</th></tr></thead>
          <tbody>
            <tr v-for="row in site.lines" :key="row.key">
              <td><SiteComposition :position="row"/></td>
              <td>{{ row.total }}</td><td>{{ row.locked }}</td><td>{{ row.available }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <div class="move-pair">
        <Quantity v-for="row in site.lines" :key="row.key" :row="row" :site="site" labeled/>
      </div>
    </section>
  </section>

  <section v-else-if="plan === '02'" class="move-ledger" aria-label="调出明细">
    <table>
      <thead>
        <tr><th>调出地点</th><th>购买状态 / 供货方</th><th>总库存</th><th>锁定库存</th><th>可售库存</th><th>调拨数量</th></tr>
      </thead>
      <tbody v-for="s in b.sites" :key="s.id" :data-origin="s.name">
        <tr v-for="(row,i) in s.lines" :key="row.key">
          <th v-if="!i" :rowspan="s.lines.length" scope="rowgroup">
            <span :title="s.address">{{ s.name }}</span>
            <span v-if="reason(s)" class="detail-secondary">{{ reason(s) }}</span>
          </th>
          <td><SiteComposition :position="row"/></td>
          <td>{{ row.total }}</td><td>{{ row.locked }}</td><td>{{ row.available }}</td>
          <td><Quantity :site="s" :row="row"/></td>
        </tr>
      </tbody>
    </table>
  </section>

  <section v-else-if="plan === '03'" class="move-pick">
    <h3>调出地点<span class="site-count">已选 {{ b.displayed.length }} 处</span></h3>
    <div class="move-choices">
      <TCheckbox v-for="s in b.sites" :key="s.id" class="move-choice" :checked="s.selected"
        :data-origin="s.name" :class="{ picked: s.selected }" :disabled="!!reason(s)" @change="value => b.toggle(s, !!value)">
        <span class="move-location">{{ s.name }}</span>
        <span class="detail-secondary">{{ reason(s) || '可调拨 ' + s.limit + ' ' + unit }}</span>
      </TCheckbox>
    </div>
    <div v-if="!b.displayed.length" class="move-empty">勾选调出地点后，分别填写调拨数量</div>
    <div v-else class="move-chosen">
      <div v-for="s in b.displayed" :key="s.id" class="move-chosen-row" :data-problem="b.attempted && !subtotal(s) || undefined">
        <div><div class="move-location">{{ s.name }}</div>
          <div class="site-address"><LocationIcon/><span>{{ s.address }}</span></div>
        </div>
        <div class="move-pair">
          <Quantity v-for="row in s.lines" :key="row.key" :site="s" :row="row" labeled/>
        </div>
      </div>
    </div>
  </section>

  <section v-else-if="plan === '04'" class="move-compose">
    <h3>调出地点<span class="site-count">{{ b.displayed.length }} 处</span></h3>
    <div v-for="s in b.displayed" :key="s.id" class="move-added" :data-added="s.id"
      :data-problem="b.attempted && !subtotal(s) || undefined">
      <div class="move-heading">
        <span class="move-location">{{ s.name }}<span class="detail-secondary">可调拨 {{ s.limit }} {{ unit }}</span></span>
        <t-button variant="text" theme="default" size="small" shape="square" :aria-label="'移除' + s.name"
          @click="b.toggle(s, false)"><template #icon><DeleteIcon/></template></t-button>
      </div>
      <div class="move-pair">
        <Quantity v-for="row in s.lines" :key="row.key" :site="s" :row="row" labeled/>
      </div>
    </div>
    <t-select v-if="addOptions.length" data-add-source :value="''" filterable placeholder="添加调出地点"
      aria-label="添加调出地点" @change="add">
      <template #prefixIcon><AddIcon/></template>
      <t-option v-for="opt in addOptions" :key="opt.value" :value="opt.value" :label="opt.label">
        <div class="move-heading"><span>{{ opt.label }}</span><span class="detail-secondary">可调拨 {{ opt.limit }} {{ unit }}</span></div>
      </t-option>
    </t-select>
    <div v-if="!b.displayed.length" class="move-empty">可添加一处或多处调出地点</div>
  </section>

  <section v-else class="move-matrix" aria-label="按购买状态调拨">
    <div class="move-grid-row move-grid-head"><span>调出地点</span><span>已购买调拨</span><span>未购买调拨</span></div>
    <div v-for="s in b.sites" :key="s.id" :data-origin="s.name" class="move-grid-row">
      <div>
        <span class="move-location">{{ s.name }}</span>
        <div class="detail-secondary">{{ reason(s) || '可调拨 ' + s.limit + ' ' + unit }}</div>
      </div>
      <div v-for="type of [own, external]" :key="type" class="move-grid-cell">
        <span class="move-mini-label">{{ type === own ? '已购买调拨' : '未购买调拨' }}</span>
        <template v-if="s.lines.some(row => row.stockType === type)">
          <Quantity v-for="row in s.lines.filter(row => row.stockType === type)" :key="row.key" :site="s" :row="row" provider/>
        </template>
        <span v-else class="detail-secondary">—</span>
      </div>
    </div>
  </section>
</template>
