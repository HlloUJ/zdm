<script setup lang="ts">
import { computed, nextTick, ref } from 'vue';
import { CascaderPanel, Popup } from 'tdesign-vue-next';
import { ChevronDownIcon, ChevronUpIcon, CloseCircleFilledIcon, SearchIcon } from 'tdesign-icons-vue-next';
import { chinaRegionKeys, chinaRegionOptions, getChinaRegionLabel, type ChinaRegionOption } from '@/utils/chinaRegions';

const props=defineProps<{split?:boolean;adaptive?:boolean}>();
const region=defineModel<string>('region',{required:true});
const detail=defineModel<string>('detail',{required:true});
const host=ref<HTMLElement>();
const open=ref(false);
const prefix=computed(()=>getChinaRegionLabel(region.value));
const query=ref('');
const street=ref<{focus:()=>void}>();
const regionFocused=ref(false);
async function chooseRegion(value:unknown){
  if(!value)return;
  await nextTick();
  street.value?.focus();
}

// 20 版的地区是输入框内的选择按钮，详情独立编辑，不拼接到输入值中。
const regionLabel=computed(()=>{
  if(!props.split || !region.value)return '';
  for(const province of chinaRegionOptions){
    for(const city of province.children??[]){
      const district=city.children?.find(row=>row.value===region.value);
      if(district)return [province.text,city.text,district.text].join(' / ');
    }
  }
  return '';
});
function toggleRegion(){
  query.value='';
  open.value=!open.value;
  host.value?.querySelector('input')?.focus();
}
function clearAddress(){
  region.value='';
  detail.value='';
  query.value='';
  open.value=false;
  if(props.adaptive)street.value?.focus();
  else host.value?.querySelector('input')?.focus();
}

// 19 版只用一个原生 input。已选区划与街道一起参与光标定位、全选和复制。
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
  if(props.split || !region.value || !(e.target instanceof HTMLInputElement))return;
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
  <div v-if="adaptive" class="address-input" :data-open="open" @keydown.esc.capture="open=false">
    <t-input ref="street" v-model="detail" autocomplete="off" aria-label="详细地址"
      placeholder="请输入街道、小区和门牌号" :input-class="{'t-input--focused':regionFocused || open}">
      <template #label>
        <div class="address-region" :title="getChinaRegionLabel(region)" @click.stop @mousedown.stop
          @focusin="regionFocused=true" @focusout="regionFocused=false">
          <t-cascader v-model="region" :keys="chinaRegionKeys" :options="chinaRegionOptions"
            clearable filterable borderless placeholder="请选择省 / 市 / 区"
            :input-props="{autoWidth:true,inputClass:'address-region-control'}"
            :popup-visible="open" @popup-visible-change="open=$event" @change="chooseRegion" />
        </div>
      </template>
      <template v-if="region || detail" #suffix>
        <t-button size="small" variant="text" shape="square" theme="default" aria-label="清空收货地址"
          title="清空收货地址" @mousedown.prevent @click.stop="clearAddress">
          <template #icon><CloseCircleFilledIcon /></template>
        </t-button>
      </template>
    </t-input>
  </div>
  <Popup v-else :visible="open" trigger="click" placement="bottom-left" overlay-class-name="t-cascader__popup"
    @visible-change="(visible,context)=>{if(context.trigger!=='trigger-element-click')open=visible}">
    <div ref="host" class="address-input" :data-open="open" @beforeinput="protectRegion"
      @keydown.down.prevent="open=true" @keydown.esc="open=false" @keydown.tab="open=false">
      <t-input v-if="split" v-model="detail" autocomplete="off" aria-label="详细地址"
        placeholder="请输入街道、小区和门牌号" @click="open=false">
        <template #label>
          <button class="region-picker" type="button" aria-label="选择省市区" :aria-expanded="open"
            :title="regionLabel || '选择省市区'" @mousedown.prevent @click.stop="toggleRegion">
            <span :class="{'region-placeholder':!regionLabel}">{{regionLabel || '请选择省 / 市 / 区'}}</span>
            <ChevronUpIcon v-if="open"/><ChevronDownIcon v-else/>
          </button>
        </template>
        <template v-if="region || detail" #suffix>
          <t-button size="small" variant="text" shape="square" theme="default" aria-label="清空收货地址"
            title="清空收货地址" @mousedown.prevent @click.stop="clearAddress">
            <template #icon><CloseCircleFilledIcon /></template>
          </t-button>
        </template>
      </t-input>
      <t-input v-else v-model="text" autocomplete="off" aria-label="收货地址"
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
      <div v-if="split" class="region-search" @keydown.esc="open=false">
        <t-input v-model="query" aria-label="搜索省市区" clearable placeholder="搜索省、市、区">
          <template #prefix-icon><SearchIcon/></template>
        </t-input>
      </div>
      <CascaderPanel :value="split && query?'':region" :options="options" :keys="chinaRegionKeys" @change="choose" />
    </template>
  </Popup>
</template>
