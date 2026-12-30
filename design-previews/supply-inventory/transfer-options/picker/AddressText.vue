<script setup lang="ts">
import { computed } from 'vue'
import { EditIcon } from 'tdesign-icons-vue-next'
import type { Choice } from './directory'

const props=defineProps<{item:Choice}>()
defineEmits<{edit:[]}>()

// Keep designations such as “A 区” and “8 号库” together without changing the address text.
const parts=computed(()=>props.item.target.address.split(/(\b[A-Za-z0-9]+ +\p{Script=Han}+)/u))
</script>

<template>
  <span>
    <span v-for="(part,i) in parts" :key="i" :class="{'address-unit':i%2===1}">{{part}}</span>
    <button v-if="item.manualAddress" type="button" class="edit-site-address"
      :aria-label="'修改'+item.target.site+'的详细地址'" title="修改详细地址" aria-haspopup="dialog" @click="$emit('edit')">
      <EditIcon size="1em" aria-hidden="true"/>
    </button>
  </span>
</template>
