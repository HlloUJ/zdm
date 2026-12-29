<script setup lang="ts">
import type { RecordRow } from './fixtures';
defineProps<{ row: RecordRow }>();
</script>
<template>
  <span v-if="row.photo" class="log-cover" aria-hidden="true">
    <img v-if="row.kind !== 'slab'" :src="row.photo" alt="">
    <img v-else :src="row.photo" alt="" class="log-stone"
      :style="{ left: (-42 - 184 * (row.tile%2))+'%', top: (-2 - 104 * Math.floor(row.tile/2))+'%' }">
  </span>
</template>
<style scoped>
.log-cover { display: inline-block; flex: none; width: var(--picture,40px); aspect-ratio: 1;
  overflow:hidden; position:relative; border-radius:var(--td-radius-default); background:var(--td-bg-color-secondarycontainer); }
.log-cover img { width: 100%; height: 100%; object-fit:cover; }
.log-cover .log-stone { width: 368%; height:416%; max-width:none; position:absolute; object-fit:fill; }
</style>
