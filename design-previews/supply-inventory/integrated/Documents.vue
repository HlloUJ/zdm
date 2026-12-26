<script setup lang="ts">
import { computed, ref } from 'vue'
import {documents,matches,sites} from './model'
import PostedLines from './PostedLines.vue'
const props=defineProps<{initial?:string}>()
const emit=defineEmits(['flow','open'])
const selected=ref(props.initial||''), q=ref(''), type=ref('全部')
const docs=computed(()=>documents.value.filter(d=>{
  const word=q.value.trim().toLowerCase()
  return (type.value==='全部'||type.value===d.direction)&&
   ([d.id,d.order,sites[d.site].name].some(t=>t.toLowerCase().includes(word))||d.lines.some(l=>matches(l.p,word)))
}))
const doc=computed(()=>docs.value.find(d=>d.id===selected.value)||docs.value[0])
</script>
<template>
 <div class="docs-grid">
  <section class="surface doc-list">
    <div class="split">
      <t-radio-group v-model="type" variant="outline" aria-label="单据方向">
        <t-radio-button v-for="v in ['全部','入库','出库']" :value="v" :key="v">{{v}}</t-radio-button>
      </t-radio-group>
      <span class="secondary">共 {{docs.length}} 单</span>
    </div>
    <t-input v-model="q" clearable placeholder="请输入单号、地点、商品名称、规格或规格编号">
      <template #prefix-icon><t-icon name="search"/></template>
    </t-input>
    <div class="doc-choices">
      <div v-for="d in docs" :key="d.id" class="doc-row" :class="{picked:doc?.id===d.id}">
        <div class="split">
          <t-space align="center"><t-tag variant="light" :theme="d.direction==='入库'?'success':'primary'">{{d.kind}}</t-tag>
          <strong>{{d.id}}</strong></t-space>
          <span class="minor">{{d.time}}</span>
        </div>
        <div class="split"><span>{{sites[d.site].name}} · {{d.lines.length}} 个规格</span>
          <span class="minor" v-if="doc?.id===d.id">当前单据</span>
          <t-link v-else theme="primary" @click="selected=d.id">详情</t-link>
        </div>
      </div>
      <t-empty v-if="!docs.length" description="没有匹配的单据"/>
    </div>
  </section>
  <article class="surface doc-main" v-if="doc">
    <div class="split row-heading"><h2>{{doc.direction}}单 {{doc.id}}</h2>
     <t-tag theme="success" variant="light">已{{doc.direction}}</t-tag>
    </div>
    <t-descriptions :column="2" :bordered="true">
     <t-descriptions-item label="单据类型">{{doc.kind}}</t-descriptions-item>
     <t-descriptions-item :label="doc.direction+'地点'">{{sites[doc.site].name}}</t-descriptions-item>
     <t-descriptions-item label="经办人">{{doc.actor}}</t-descriptions-item>
     <t-descriptions-item label="操作时间">{{doc.time}}</t-descriptions-item>
     <t-descriptions-item v-if="doc.order" label="关联订单" :span="2">{{doc.order}}</t-descriptions-item>
     <t-descriptions-item label="备注" :span="2">{{doc.note||'—'}}</t-descriptions-item>
    </t-descriptions>
    <div class="split doc-sub"><h2>库存变动</h2><t-link theme="primary" @click="emit('flow',doc.id)">查看本单流水</t-link></div>
    <PostedLines :doc="doc" compact/>
    <div class="doc-sub"><h2>当前库存</h2>
     <div class="current-line" v-for="{p} in doc.lines" :key="p.id">
       <div><strong>{{p.name}}</strong><p class="minor">{{p.spec}} · {{p.id}}</p></div>
       <div><span class="secondary">{{sites[doc.site].name}}可售 </span><strong>{{p.bins[doc.site].free}} {{p.unit}}</strong></div>
       <t-link theme="primary" @click="emit('open',p,'balance',doc.site)">库存详情</t-link>
     </div>
    </div>
  </article>
  <div v-else class="surface"><t-empty description="请调整筛选条件，选择一张出入库单"/></div>
 </div>
</template>
