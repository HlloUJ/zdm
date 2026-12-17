<script setup lang="ts">
import { nextTick, ref } from 'vue';
import { CloseCircleFilledIcon } from 'tdesign-icons-vue-next';
import { chinaRegionKeys, chinaRegionOptions, getChinaRegionLabel } from '@/utils/chinaRegions';

const region=defineModel<string>('region',{required:true});
const detail=defineModel<string>('detail',{required:true});
const open = ref(false);
const street=ref<{focus:()=>void}>();
const regionFocused=ref(false);
async function chooseRegion(value:unknown){
  if(!value)return;
  await nextTick();
  street.value?.focus();
}

function clearAddress() {
  region.value = '';
  detail.value = '';
  open.value = false;
  street.value?.focus();
}
</script>

<template>
  <div class="address-input" :data-open="open" @keydown.esc.capture="open=false">
    <t-input ref="street" v-model="detail" autocomplete="off" :maxlength="500" :show-limit-number="false" aria-label="详细地址"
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
</template>
