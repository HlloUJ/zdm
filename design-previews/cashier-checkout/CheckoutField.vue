<script setup lang="ts">
import { FormItem } from 'tdesign-vue-next';
import { checkoutFields } from './order';

defineProps<{ label:string; name:string }>();
</script>

<template>
  <FormItem v-if="checkoutFields" :label="label" :name="name" required-mark><slot/></FormItem>
  <label v-else>{{label}}<slot/></label>
</template>
