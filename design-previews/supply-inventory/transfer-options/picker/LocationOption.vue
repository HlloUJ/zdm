<script setup lang="ts">
import { Checkbox as TCheckbox } from 'tdesign-vue-next'
import type { Choice } from './directory'
const props=defineProps<{item:Choice;checked:boolean;address?:boolean;hideOwner?:boolean;showCategory?:boolean}>()
const emit=defineEmits<{toggle:[]}>()
function requestAddress(event:MouseEvent) {
  if(!props.address || props.item.target.address?.trim()) return
  // Don't let the native checkbox toggle until the address is saved.
  event.preventDefault()
  emit('toggle')
}
</script>

<template>
  <TCheckbox :checked="checked" class="target-option" :data-site="item.target.site" :data-owner="item.owner"
    :title="address?undefined:item.target.address" @click.capture="requestAddress" @change="emit('toggle')">
    <span class="option-site">{{item.target.site}}</span>
    <span v-if="showCategory" class="option-category">{{item.category}}</span>
    <span v-if="item.owner && !hideOwner" class="option-unit">{{item.owner}}</span>
    <span v-if="address && item.target.address?.trim()" class="option-address">{{item.target.address}}</span>
    <span v-else-if="address" class="option-address needs-address">点击补充详细地址</span>
  </TCheckbox>
</template>
