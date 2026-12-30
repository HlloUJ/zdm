<script setup lang="ts">
import { EditIcon } from 'tdesign-icons-vue-next'
import type { Choice } from './directory'

defineProps<{item:Choice}>()
defineEmits<{edit:[]}>()
</script>

<template>
  <span>{{item.target.address}}<button v-if="item.manualAddress" type="button" class="edit-site-address"
    :aria-label="'修改'+item.target.site+'的详细地址'" title="修改详细地址" aria-haspopup="dialog" @click="$emit('edit')">
    <EditIcon size="1em" aria-hidden="true"/>
  </button></span>
</template>
