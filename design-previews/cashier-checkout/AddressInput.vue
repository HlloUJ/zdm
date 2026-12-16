<script setup lang="ts">
import { computed, nextTick, ref } from 'vue';
import { CascaderPanel, Popup } from 'tdesign-vue-next';
import { ChevronDownIcon, ChevronUpIcon, CloseCircleFilledIcon } from 'tdesign-icons-vue-next';
import { chinaRegionKeys, chinaRegionOptions, getChinaRegionLabel, type ChinaRegionOption } from '@/utils/chinaRegions';

const region=defineModel<string>('region',{required:true});
const detail=defineModel<string>('detail',{required:true});
const host=ref<HTMLElement>();
const open=ref(false);
const prefix=computed(()=>getChinaRegionLabel(region.value));
const query=ref('');

// 只用一个原生 input。已选区划与街道一起参与光标定位、全选和复制。
const text=computed({
  get:()=>region.value ? prefix.value+detail.value : query.value,
  set:(value:string)=>{
    if(region.value && value.startsWith(prefix.value)){
      detail.value=value.slice(prefix.value.length);
      open.value=false;
      return;
    }
    region.value='';
    detail.value='';
    query.value=value;
    open.value=!!value;
  },
});

// 选区前直接在原输入框中按地名筛选。
const options=computed(()=>{
  const term=query.value.trim();
  if(!term)return chinaRegionOptions;
  function matching(nodes:ChinaRegionOption[],path:string):ChinaRegionOption[]{
    return nodes.flatMap(node=>{
      const full=path+node.text;
      if(full.includes(term))return [node];
      const children=matching(node.children??[],full);
      return children.length?[{...node,children}]:[];
    });
  }
  return matching(chinaRegionOptions,'');
});

async function choose(value:unknown){
  if(typeof value!=='string'||!getChinaRegionLabel(value))return;
  query.value='';
  region.value=value;
  open.value=false;
  await nextTick();
  const input=host.value?.querySelector('input');
  if(input){
    input.focus();
    input.setSelectionRange(input.value.length,input.value.length);
  }
}

function clickText({e}:{e:MouseEvent}){
  if(!(e.target instanceof HTMLInputElement))return;
  if(e.target.selectionStart!==e.target.selectionEnd)return;
  open.value=!region.value || (e.target.selectionStart??0)<prefix.value.length;
}
function protectRegion(e:InputEvent){
  if(!region.value || !(e.target instanceof HTMLInputElement))return;
  const {selectionStart:start,selectionEnd:end,value}=e.target;
  if(start===null || end===null || (start===0 && end===value.length))return;
  // 行政区从菜单改选，退格到省市区边界时保留已填的详细地址。
  if(start<prefix.value.length || (start===end && start===prefix.value.length && e.inputType.endsWith('Backward'))){
    e.preventDefault();
    open.value=true;
  }
}
</script>

<template>
  <Popup :visible="open" trigger="click" placement="bottom-left" overlay-class-name="t-cascader__popup"
    @visible-change="(visible,context)=>{if(context.trigger!=='trigger-element-click')open=visible}">
    <div ref="host" class="address-input" :data-open="open" @beforeinput="protectRegion"
      @keydown.down.prevent="open=true" @keydown.esc="open=false" @keydown.tab="open=false">
      <t-input v-model="text" autocomplete="off" aria-label="收货地址"
        placeholder="请选择省市区，再输入街道、小区和门牌号" @click="clickText">
        <template #suffix>
          <t-button v-if="text" size="small" variant="text" shape="square" theme="default" aria-label="清空收货地址"
            @mousedown.prevent @click.stop="text=''">
            <template #icon><CloseCircleFilledIcon /></template>
          </t-button>
          <t-button size="small" variant="text" shape="square" theme="default" aria-label="选择省市区"
            :aria-expanded="open" @mousedown.prevent @click.stop="open=!open">
            <template #icon><ChevronUpIcon v-if="open"/><ChevronDownIcon v-else/></template>
          </t-button>
        </template>
      </t-input>
    </div>
    <template #content>
      <CascaderPanel :value="region" :options="options" :keys="chinaRegionKeys" @change="choose" />
    </template>
  </Popup>
</template>
