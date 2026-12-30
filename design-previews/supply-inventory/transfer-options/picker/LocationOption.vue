<script setup lang="ts">
import { Checkbox as TCheckbox } from 'tdesign-vue-next'
import type { Choice } from './directory'
defineProps<{item:Choice;checked:boolean;address?:boolean;hideOwner?:boolean}>()
const emit=defineEmits<{toggle:[]}>()
</script>

<template>
  <TCheckbox :checked="checked" class="target-option" :data-site="item.target.site" :data-owner="item.owner"
    :title="address?undefined:item.target.address" @change="emit('toggle')">
    <span class="option-site">{{item.target.site}}</span>
    <span v-if="item.owner && !hideOwner" class="option-unit">{{item.owner}}</span>
    <span v-if="address" class="option-address">{{item.target.address || '暂未登记地址'}}</span>
  </TCheckbox>
</template>
