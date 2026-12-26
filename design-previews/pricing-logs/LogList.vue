<script setup lang="ts">
import { computed } from 'vue';
import { ArrowRightIcon, CheckIcon } from 'tdesign-icons-vue-next';
import { levels, logMinute, yuan, type RecordRow } from './fixtures';
import Cover from './Cover.vue';
const props = defineProps<{ rows: RecordRow[]; plan: number; slab:boolean }>();
defineEmits<{ detail:[row:RecordRow] }>();
const columns = computed(()=>{
  const subject = { colKey:'subject', title:props.slab?'大板信息':'商品信息',minWidth:props.slab?252:224 };
  const type = { colKey:'type',title:'操作类型',width:110 };
  const content = { colKey:'content',title:'操作内容',minWidth:202 };
  const operator = { colKey:'user',title:'操作人',width:98 };
  const time = { colKey:'when',title:'操作时间',width:180 };
  const actor = { colKey:'actor',title:'操作人 / 操作时间',width:184 };
  const count = { colKey:'count',title:'变更项数',width:102,align:'center' };
  const action = { colKey:'action',title:'操作',width:74,fixed:'right' };
  switch (props.plan) {
    case 2: return [time, subject,type,content,count,operator,action];
    case 3: return [subject,type,{colKey:'first',title:'首项变更',minWidth:234},content,actor,action];
    case 4: return [subject,type,...levels.map((title,i)=>({colKey:'level'+i,title,width:86,align:'center'})),count,actor,action];
    case 5: return [subject,{colKey:'scope',title:props.slab?'大板编号 / 尺寸':'变更规格',minWidth:220},type,content,actor,action];
    case 6: return [
      subject, { colKey:'scope', title: props.slab ? '大板编号 / 尺寸' : '规格信息', minWidth:186 },
      { colKey:'user', title:'操作人', minWidth:98 }, { colKey:'when', title:'操作时间', minWidth:180 }, action,
    ];
    default:return [subject,type,content,operator,time,action];
  }
});
const first = (row:RecordRow) => row.items[0].indices[0];
const sample = (row:RecordRow, side:'before'|'after')=>{
  const price = row.items[0][side][first(row)];
  if (!price) return '未定价';
  if (row.items[0].before[first(row)]?.amount === row.items[0].after[first(row)]?.amount)
    return price.source==='auto' ? '跟随配置' : '手工价格';
  return yuan(price.amount);
};
</script>
<template>
  <t-table row-key="id" :data="rows" :columns="columns" table-layout="auto" hover size="small" class="pricing-records">
    <template #subject="{row}">
      <div class="identity">
        <Cover v-if="plan!==2" :row="row"/>
        <div><div class="primary">{{ row.name }}</div>
          <div class="meta">商品ID {{row.productId}}<span v-if="slab && plan!==5 && plan!==6"> · {{row.items[0].label}}</span></div>
        </div>
      </div>
    </template>
    <template #type="{row}">
      <t-tag v-if="plan===1 || plan===5" variant="light"
        :theme="row.action==='批量定价'?'warning':row.action==='配置联动'?'default':'primary'">{{row.action}}</t-tag>
      <span v-else>{{row.action}}</span>
    </template>
    <template #content="{row}">
      <template v-if="plan===2">
        <div>{{row.note}}</div><div class="meta">{{row.batch ? '批次 '+row.batch : row.summary}}</div>
      </template>
      <template v-else>
        <div>{{row.summary}}</div>
        <div v-if="plan!==3 || row.batch" class="meta">{{row.batch ? '批次 '+row.batch : row.note}}</div>
      </template>
    </template>
    <template #scope="{row}">
      <div>{{row.items[0].label}}<span v-if="row.items.length>1"> 等 {{row.items.length}} 个规格</span></div>
      <div class="meta">{{row.items[0].ref}}</div>
    </template>
    <template #count="{row}">{{row.count}}</template>
    <template #actor="{row}">
      <div>{{row.user}}</div><div class="meta">{{row.when}}</div>
    </template>
    <template #when="{row}">
      <template v-if="plan===2"><div class="primary">{{row.when.slice(11)}}</div><div class="meta">{{row.when.slice(0,10)}}</div></template>
      <span v-else>{{ plan === 6 ? logMinute(row.when) : row.when }}</span>
    </template>
    <template #first="{row}">
      <div class="price-arrow"><span>{{sample(row,'before')}}</span><ArrowRightIcon/><span class="accent">{{sample(row,'after')}}</span></div>
      <div class="meta">{{levels[first(row)]}}<span v-if="!slab"> · {{row.items[0].ref}}</span></div>
    </template>
    <template v-for="(_,i) in levels" :key="i" #[`level${i}`]="{row}">
      <CheckIcon v-if="row.fields.includes(i)" class="accent" :aria-label="levels[i]+'有变更'"/>
      <span v-else class="meta">—</span>
    </template>
    <template #action="{row}">
      <t-link theme="primary" hover="color" :data-detail="row.id" @click="$emit('detail',row)">详情</t-link>
    </template>
    <template #empty>暂无符合条件的操作日志</template>
  </t-table>
</template>
