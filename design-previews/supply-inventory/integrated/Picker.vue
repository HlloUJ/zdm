<script setup lang="ts">
import {computed,ref} from 'vue'
import {items,sites,matches,type Draft} from './model'
import Goods from '../Goods.vue'
const props=defineProps<{draft:Draft}>()
const emit=defineEmits(['cancel','add'])
const chosen=ref<string[]>([])
const query=ref(''),kind=ref('全部')
const out=computed(()=>props.draft.direction==='出库')
const list=computed(()=>items.filter(p=>(kind.value==='全部'||p.kind===kind.value)&&matches(p,query.value)))
const added=(id:string)=>props.draft.lines.some(l=>l.sku===id)
function toggle(id:string){
  chosen.value=chosen.value.includes(id)?chosen.value.filter(s=>s!==id):[...chosen.value,id]
}
</script>
<template>
 <t-drawer visible :close-btn="true" header="选择商品规格" size="min(780px, 100%)" @close="emit('cancel')">
   <div class="inventory selection">
     <div class="split">
       <strong>{{sites[draft.site].name}}</strong>
       <span class="secondary">{{out?'仅可选择本地点有可售库存的规格':'可选择尚未入库的规格'}}</span>
     </div>
     <div class="split picker-filter">
       <t-radio-group v-model="kind" variant="outline">
         <t-radio-button v-for="v in ['全部','成品现货','配件']" :value="v" :key="v">{{v}}</t-radio-button>
       </t-radio-group>
       <t-input v-model="query" clearable style="width:290px" placeholder="请输入商品名称、规格或规格编号"><template #prefix-icon><t-icon name="search"/></template></t-input>
     </div>
     <div class="select-scroll">
       <div class="pick-row pick-head"><span></span><span>商品信息</span><span>销售规格</span><span>库存</span><span>锁定</span><span>可售</span></div>
       <div v-for="p in list" :key="p.id" class="pick-row" :data-sku="p.id" :class="{picked:chosen.includes(p.id)}">
         <t-checkbox :checked="added(p.id)||chosen.includes(p.id)" :aria-label="'选择'+p.id"
           :disabled="added(p.id)||(out&&!p.bins[draft.site].free)" @change="toggle(p.id)"/>
         <Goods :p="p"/><div>{{p.spec}}<p class="minor">{{added(p.id)?'已添加':out&&!p.bins[draft.site].free?'不可出库':'单位 · '+p.unit}}</p></div>
         <span>{{p.bins[draft.site].stock}}</span><span>{{p.bins[draft.site].locked}}</span>
         <strong :class="{available:p.bins[draft.site].free}">{{p.bins[draft.site].free}}</strong>
       </div>
       <t-empty v-if="!list.length" description="没有匹配的商品规格，请更换关键词"/>
     </div>
   </div>
   <template #footer>
     <div class="sheet-buttons"><t-button theme="primary" :disabled="!chosen.length" @click="emit('add',chosen)">确认添加</t-button>
       <t-button theme="default" @click="emit('cancel')">取消</t-button>
       <span class="secondary">已选 {{chosen.length}} 个规格</span>
     </div>
   </template>
 </t-drawer>
</template>
