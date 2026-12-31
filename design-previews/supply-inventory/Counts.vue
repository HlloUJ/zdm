<script setup lang="ts">
import {ref,computed} from 'vue'
import {cases,numberText,flows,locks,type CountCase} from './model'
import Goods from './Goods.vue'
const emit=defineEmits(['open','ticket'])
const filter=ref('全部'),focus=ref(0)
const list=computed(()=>cases.filter(c=>filter.value==='全部'||(filter.value==='盘亏'?c.diff<0:c.diff>0)))
const check=computed(()=>list.value[focus.value]||list.value[0])
const notes=computed(()=>flows.filter(f=>f.site===check.value.site && f.p.id===check.value.p.id))
const lock=computed(()=>locks.find(l=>l.site===check.value.site && l.p.id===check.value.p.id))
const checked=ref<string[]>([])
function toggle(c:CountCase){
 checked.value=checked.value.includes(c.ref)?checked.value.filter(ref=>ref!==c.ref):[...checked.value,c.ref]
}
</script>
<template>
  <div class="counts-grid">
    <div class="surface case-list">
      <div class="split">
        <h2>待核对 <span class="secondary">{{list.length}} 项</span></h2>
        <t-radio-group v-model="filter" variant="default-filled" @change="focus=0">
          <t-radio-button v-for="t in ['全部','盘亏','盘盈']" :key="t" :value="t">{{t}}</t-radio-button>
        </t-radio-group>
      </div>
      <div class="case-head"><span>商品 / 盘点地点</span><span>账面</span><span>实盘</span><span>差异</span></div>
      <div v-for="(c,i) in list" :key="c.ref" class="case-item" :class="{picked:i===focus}">
        <div class="case-info"><Goods :p="c.p" compact/><span>{{c.bin.stock}}</span><span>{{c.actual}}</span>
          <strong :class="c.diff<0?'attention':'available'">{{numberText(c.diff)}} {{c.p.unit}}</strong>
        </div>
        <div class="split case-foot">
          <span class="secondary">{{c.bin.name}}</span>
          <t-tag v-if="checked.includes(c.ref)" variant="light">待复盘</t-tag>
          <t-tag v-else-if="c.risk" theme="danger" variant="light">涉及锁定订单</t-tag>
          <span v-else class="minor">{{c.time}}</span>
          <span v-if="i===focus" class="secondary">核对中</span><t-link v-else theme="primary" @click="focus=i">核对</t-link>
        </div>
      </div>
    </div>
    <article class="surface case-detail">
      <div class="split"><h2>盘点单 {{check.ref}}</h2><span class="secondary">{{check.time}}</span></div>
      <div class="split detail-intro"><Goods large :p="check.p"/><div class="align-end"><strong>{{check.bin.name}}</strong><p class="minor">盘点人 {{check.bin.owner}}</p></div></div>
      <dl class="location-stats">
        <div><dt>账面库存</dt><dd>{{check.bin.stock}}</dd></div>
        <div><dt>实盘数量</dt><dd>{{check.actual}}</dd></div>
        <div><dt>盘点差异</dt><dd :class="check.diff<0?'attention':'available'">{{numberText(check.diff)}}</dd></div>
        <div><dt>锁定数量</dt><dd>{{check.bin.locked}}</dd></div>
      </dl>
      <t-alert v-if="check.risk" theme="warning" :message="'实盘比锁定少 '+(check.bin.locked-check.actual)+' '+check.p.unit+'，请先核对订单 '+lock?.order+'。'"/>
      <div class="case-remark"><strong>盘点备注</strong><p>{{check.note}}</p></div>
      <div class="split"><h2>该地点近期变动</h2><t-link theme="primary" @click="emit('open',check.p,'flow',check.site)">查看流水</t-link></div>
      <div class="movement" v-for="f in notes" :key="f.ref+f.time">
        <span class="secondary">{{f.time}}</span><span>{{f.kind}}</span><span>{{f.ref}}</span>
        <span class="align-end">{{f.ds?'库存 '+numberText(f.ds):'锁定 '+numberText(f.dl)}}</span>
      </div>
      <div class="case-actions"><t-button theme="primary" @click="toggle(check)">{{checked.includes(check.ref)?'撤销复盘标记':'标记待复盘'}}</t-button>
        <t-button theme="default" variant="outline" @click="emit('open',check.p,'lock',check.site)">核对锁定</t-button>
        <span class="minor">复盘标记不改变库存</span>
      </div>
    </article>
  </div>
</template>
