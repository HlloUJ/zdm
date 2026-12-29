<script setup lang="ts">
import { nextTick } from 'vue'
import { AddIcon, ArrowRightIcon, DeleteIcon, Edit1Icon } from 'tdesign-icons-vue-next'
import { own,external } from '../simple/stock'
import { useAllocation } from './draft'
import Amount from './Amount.vue'

const b=useAllocation()
const options=b.sites.map(s=>({value:s.name,label:s.name,disabled:!s.limit}))
async function add() {
  const d=b.add()
  await nextTick()
  document.querySelector<HTMLInputElement>('[data-from="'+d.id+'"] input')?.focus()
}
</script>
<template>
  <div class="alloc-between alloc-title">
    <h3>调拨明细<span class="site-count">{{b.drops.length}} 条</span></h3>
    <t-link data-add-route theme="primary" hover="color" href="#" @click.prevent="add">
      <template #prefixIcon><AddIcon/></template>添加路线
    </t-link>
  </div>
  <div class="alloc-scroll">
    <table class="alloc-table alloc-routes">
      <colgroup><col style="width:25%"/><col style="width:36px"/><col style="width:26%"/><col/><col/><col style="width:54px"/></colgroup>
      <thead><tr><th>调出地点</th><th/><th>调入地点</th><th>已购买调拨</th><th>未购买调拨</th><th/></tr></thead>
      <tbody>
        <tr v-for="(d,i) in b.drops" :key="d.id">
          <td>
            <t-select :data-from="d.id" :value="d.from" :options="options" filterable placeholder="请选择调出地点"
              :aria-label="'调出地点'+(i+1)"
              @change="b.updateFrom(d,String($event))"/>
            <div class="alloc-sub" v-if="b.source(d)">可调拨 {{b.source(d)?.limit}} {{b.unit}}</div>
          </td>
          <td class="alloc-arrow"><ArrowRightIcon/></td>
          <td>
            <t-link hover="color" :theme="d.to?'default':'primary'" :data-choose="d.id" :disabled="!d.from" href="#" @click.prevent="d.from && b.openTarget(d)">
              <span class="alloc-route-choose" :title="d.to?.address">{{b.name(d)||'选择调入地点'}}</span>
              <template #suffixIcon><Edit1Icon v-if="d.to"/><AddIcon v-else/></template>
            </t-link>
            <div class="alloc-sub" v-if="d.to">{{ d.to.place }} · 本次调入 {{b.atTarget(d)}} {{b.unit}}</div>
          </td>
          <td v-for="type of [own,external]" :key="type">
            <template v-if="b.source(d)?.lines.some(l=>l.stockType===type)">
              <div v-for="l of b.source(d)?.lines.filter(l=>l.stockType===type)" :key="l.key">
                <Amount :line="l" :drop="d" compact/>
                <div v-if="l.provider" class="alloc-sub">{{l.provider}}</div>
              </div>
            </template>
            <span class="alloc-sub" v-else>—</span>
          </td>
          <td><t-button shape="square" size="small" theme="default" variant="text" :aria-label="'移除路线'+(i+1)" @click="b.remove(d)">
            <template #icon><DeleteIcon/></template>
          </t-button></td>
        </tr>
      </tbody>
    </table>
  </div>
</template>
