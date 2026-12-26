<script setup lang="ts">
import { computed, ref, h } from 'vue';
import { ArrowRightIcon, ChevronRightIcon } from 'tdesign-icons-vue-next';
import SalesLogFullscreen from '@/pages/finished-stock/management/components/SalesLogFullscreen.vue';
import { levels, yuan, type RecordRow, type Price, type Item } from './fixtures';
import Cover from './Cover.vue';
import Value from './Value.vue';

const props = defineProps<{ row:RecordRow; plan:number }>();
const slab = props.row.kind==='slab';
const only = ref(props.plan===3), active = ref(0);
const objects = computed(()=>props.plan===5 ? [props.row.items[active.value]] : props.row.items);
const target = slab ? '大板编号 / 尺寸' : '规格 / 规格ID';
const labels = ['','价格对比','价格对比','价格明细','按价格项对比','价格对比'];
const rows = computed(()=>objects.value.flatMap(item=>
  (props.plan===1?['before','after']:['after']).map(side=>({key:item.ref+side,item,side}))));
const locs = computed(()=>levels.map((name,i)=>({name,i})).filter(({i})=>!only.value || objects.value.some(it=>it.indices.includes(i))));
const productCol = { colKey:'item',title:target,width:slab?194:166,fixed:'left'};
const beforeAfter = { colKey:'side',title:'对比',width:80 };
const cost = { colKey:'cost',title:'成本价',width:96,align:'right' };
const matCols = computed(()=>[productCol,beforeAfter,cost,...locs.value.map(({name,i})=>({
  colKey:'p'+i,title:name,align:'center',minWidth:157
}))]);
const span = ({rowIndex,col}:{rowIndex:number;col:{colKey:string}}) =>
  props.plan===1 && rowIndex%2===0 && ['item','cost'].includes(col.colKey)?{rowspan:2,colspan:1}:{};
const vertical = computed(()=>objects.value.flatMap(item=>levels.map((name,i)=>({
  item,key:item.ref+i,name,i,old:item.before[i],current:item.after[i],changed:item.indices.includes(i),
})).filter(line=>!only.value || line.changed)));
const detailCols = computed(()=>[
  ...(props.plan===5?[]:[productCol,cost]),
  {colKey:'name',title:'价格项',minWidth:105},
  {colKey:'old',title:'修改前',align:'center',minWidth:175},
  {colKey:'current',title:'修改后',align:'center',minWidth:175},
  {colKey:'gap',title:'金额变化',align:'right',minWidth:108},
]);
function mergeFields({row,rowIndex,col}:{row:{item:Item};rowIndex:number;col:{colKey:string}}) {
  if (!['item','cost'].includes(col.colKey) || vertical.value[rowIndex-1]?.item === row.item) return {};
  return { rowspan: only.value ? row.item.indices.length : levels.length, colspan:1 };
}
const pivotCols = computed(()=>[
  {colKey:'name',title:'价格项',width:128,fixed:'left'},
  ...objects.value.map((item,k)=>({colKey:'v'+k,title:()=>h('div',[
    h('div',{class:'primary'},item.label), h('div',{class:'meta'}, item.ref+' · 成本价 '+yuan(item.cost))
  ]),align:'center',minWidth:objects.value.length===1?485:280})),
  ...(slab ? [{colKey:'gap',title:'金额变化',align:'right',width:160}] : [])
]);
function diff(old:Price,next:Price) {
  if (!old) return '首次定价';
  if (!next) return '未定价';
  if (next.amount===old.amount) return next.source!==old.source ? '仅来源变化' : '—';
  return (next.amount>old.amount ? '+' : '−') + yuan(Math.abs(next.amount-old.amount));
}
function showItem(item:Item, i:number) { return !only.value || item.indices.includes(i); }
</script>
<template>
  <div class="pricing-detail" :data-plan="plan">
    <header class="context">
      <div class="identity context-title">
        <Cover :row="row"/>
        <div><div class="product-title">{{row.name}}</div><div class="meta">商品ID {{row.productId}}</div></div>
      </div>
      <div><div class="meta">操作类型</div><div>{{row.action}}</div></div>
      <div v-if="row.batch"><div class="meta">定价批次</div><div>{{row.batch}}</div></div>
      <div><div class="meta">操作人</div><div>{{row.user}}</div></div>
      <div><div class="meta">操作时间</div><div>{{row.when}}</div></div>
    </header>
    <section>
      <div class="change-section-title">
        <h3>{{labels[plan]}}</h3><span class="summary">{{row.summary}}</span>
        <div class="legend">
          <span>系数 / 金额</span>
          <span><t-tag theme="primary" variant="light" size="small">跟</t-tag> 跟随配置</span>
          <span><t-tag theme="warning" variant="light" size="small">手</t-tag> 手工价格</span>
        </div>
        <t-checkbox v-model="only" data-only>仅看变更</t-checkbox>
      </div>
      <SalesLogFullscreen :title="row.name+' · '+labels[plan]+'　'+row.summary">
        <div class="comparison" :data-mode="plan">
          <t-table v-if="plan===1 || plan===2" row-key="key" :columns="matCols" :data="rows"
            :rowspan-and-colspan="span" bordered size="small" table-layout="auto">
            <template #item="{row:r}">
              <div class="primary">{{r.item.label}}</div><div class="meta">{{r.item.ref}}</div>
            </template>
            <template #side="{ row:r }">
              <div v-if="plan===1" :class="r.side==='after'?'primary':'muted'">{{r.side==='before'?'修改前':'修改后'}}</div>
              <div v-else class="two-lines"><span class="muted">修改前</span><span class="primary">修改后</span></div>
            </template>
            <template #cost="{row:r}">{{yuan(r.item.cost)}}</template>
            <template v-for="({i}) in locs" :key="i" #[`p${i}`]="{row:r}">
              <template v-if="showItem(r.item,i)">
                <template v-if="plan===1">
                  <Value :price="r.item[r.side][i]" :previous="r.item.before[i]" :changed="r.side==='after' && r.item.indices.includes(i)"/>
                </template>
                <div v-else-if="r.item.indices.includes(i)" class="two-lines">
                  <Value :price="r.item.before[i]"/>
                  <Value :price="r.item.after[i]" :previous="r.item.before[i]" changed/>
                </div>
                <div v-else class="unchanged"><Value :price="r.item.after[i]"/></div>
              </template>
              <span v-else class="meta">—</span>
            </template>
          </t-table>
          <t-table v-else-if="plan===4" row-key="i" :columns="pivotCols" :data="locs" table-layout="auto" bordered size="small">
            <template v-for="(item,k) in objects" :key="k" #[`v${k}`]="{row:r}">
              <div v-if="item.indices.includes(r.i)" class="pivot-values" :class="{'wide-pair':objects.length===1}">
                <span class="pair-line"><small>修改前</small><Value :price="item.before[r.i]"/></span>
                <ArrowRightIcon v-if="objects.length===1" />
                <span class="pair-line"><small>修改后</small><Value :price="item.after[r.i]" :previous="item.before[r.i]" changed/></span>
              </div>
              <Value v-else-if="!only" :price="item.after[r.i]"/>
              <span v-else class="meta">—</span>
            </template>
            <template #gap="{row:r}">{{diff(objects[0].before[r.i],objects[0].after[r.i])}}</template>
          </t-table>
          <div v-else class="item-table" :class="{'split-view':plan===5}">
            <aside v-if="plan===5" class="choice-panel">
              <p>{{slab?'大板信息':'变更规格（'+row.items.length+'）'}}</p>
              <button v-for="(it,index) in row.items" :key="it.ref" type="button" :aria-pressed="index===active"
                class="choice" @click="active=index">
                <span><span class="primary">{{it.label}}</span><span class="meta">{{it.ref}}</span></span>
                <ChevronRightIcon v-if="row.items.length>1" />
              </button>
              <div class="unit-cost">成本价　<span class="primary">{{yuan(objects[0].cost)}}</span></div>
            </aside>
            <div class="price-table">
              <t-table row-key="key" :columns="detailCols" :data="vertical" :rowspan-and-colspan="mergeFields"
                :bordered="plan===3" table-layout="auto" size="small">
                <template #item="{row:r}"><div class="primary">{{r.item.label}}</div><div class="meta">{{r.item.ref}}</div></template>
                <template #cost="{row:r}">{{yuan(r.item.cost)}}</template>
                <template #old="{row:r}"><Value :price="r.old"/></template>
                <template #current="{row:r}"><Value :price="r.current" :previous="r.old" :changed="r.changed"/></template>
                <template #gap="{row:r}"><span :class="r.changed?'primary':'meta'">{{diff(r.old,r.current)}}</span></template>
              </t-table>
            </div>
          </div>
        </div>
      </SalesLogFullscreen>
    </section>
  </div>
</template>
