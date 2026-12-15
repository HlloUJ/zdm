<template>
  <div class="admin-brand" role="img" aria-label="装点猫">
    <svg class="face" viewBox="834 198 378 360" aria-hidden="true">
      <defs>
        <clipPath :id="clip">
          <path d="M919 282Q936 229 979 219Q984 204 1003 208L1007 213Q1074 212 1089 270Q1109 274 1125 284
          Q1179 274 1190 297Q1202 334 1170 387Q1177 419 1169 445L1202 455Q1196 462 1175 476L1197 489
          Q1130 544 1029 547Q928 548 852 489L875 475L844 455L879 444Q873 416 880 390Q837 320 852 294Q871 276 919 282Z" />
        </clipPath>
      </defs>
      <image :href="plush" width="1536" height="1024" :clip-path="'url(#' + clip + ')'" />
    </svg>
    <span aria-hidden="true">装点猫</span>
  </div>
</template>

<script setup lang="ts">
import { useId } from 'vue';
import plush from '@/pages/login/airy.png';

const clip = 'mask-' + useId();
</script>

<style scoped>
.admin-brand {
  position: relative;
  width: 88px;
  height: 52px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  white-space: nowrap;
  font: var(--td-font-title-medium);
  color: #17263c;
}

.face {
  width: 37px;
  flex: none;
}
</style>
