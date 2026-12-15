<template>
  <div class="lockup" :class="'mark-' + version" role="img" aria-label="装点猫">
    <svg v-if="version === 1" class="face" viewBox="385 322 788 746" aria-hidden="true">
      <defs>
        <clipPath :id="clip">
          <path :d="face" />
        </clipPath>
      </defs>
      <image :href="original" width="3483" height="1524" :clip-path="'url(#' + clip + ')'" />
      <path :d="face" fill="none" stroke="#342931" stroke-width="17" stroke-linejoin="round"/>
    </svg>

    <svg v-if="version === 2" class="face plush" viewBox="834 198 378 360" aria-hidden="true">
      <defs>
        <clipPath :id="clip">
          <path d="M919 282Q936 229 979 219Q984 204 1003 208L1007 213Q1074 212 1089 270Q1109 274 1125 284
          Q1179 274 1190 297Q1202 334 1170 387Q1177 419 1169 445L1202 455Q1196 462 1175 476L1197 489
          Q1130 544 1029 547Q928 548 852 489L875 475L844 455L879 444Q873 416 880 390Q837 320 852 294Q871 276 919 282Z" />
        </clipPath>
      </defs>
      <image :href="plush" width="1536" height="1024" :clip-path="'url(#' + clip + ')'" />
    </svg>

    <template v-if="version === 3">
      <svg class="peek" viewBox="245 22 1046 830" aria-hidden="true">
        <image :href="peek" width="1536" height="1024" />
      </svg>
      <svg class="paws" viewBox="0 0 54 9" aria-hidden="true">
        <g v-for="x in [1, 43]" :key="x" :transform="'translate(' + x + ',1)'"
           stroke="#27324b" fill="#fff4df" stroke-linecap="round" stroke-width=".9">
          <path d="M0 4Q0 0 5 0T10 4Q10 7 7 6Q5 8 3 6Q0 7 0 4Z"/>
          <path d="M3 6Q2 5 3 4M7 6Q8 5 7 4" fill="none"/>
        </g>
      </svg>
    </template>

    <svg v-if="version === 4" class="face outline" viewBox="0 0 44 42" aria-hidden="true">
      <g stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
        <path d="M13 11 4 8Q2 8 3 12L6 22V26L2 28L6 30L4 32Q22 46 40 32L38 30L42 28L38 26V22L41 11Q42 8 39 8L32 10" fill="#fff" stroke-width="2.5"/>
        <path d="M10 15C8 9 14 2 22 2Q29 2 31 8Q36 9 38 15Q31 10 24 13Q16 17 10 15Z" fill="currentColor" stroke-width="1.6"/>
        <path d="M15 13Q21 7 30 8.6" fill="none" stroke="white" stroke-width="1.6"/>
        <g fill="currentColor" stroke="none">
          <ellipse cx="14.3" cy="24" rx="5.4" ry="6.1"/>
          <ellipse cx="29.7" cy="24" rx="5.4" ry="6.1"/>
          <circle cx="16.1" cy="22.7" r="1.8" fill="white"/><circle cx="27.9" cy="22.7" r="1.8" fill="white"/>
          <path d="M19.6 26Q22 25 24.4 26L22 29Z"/>
        </g>
        <path d="M18.8 30Q21 31 22 28Q23 31 25.2 30" fill="none" stroke-width="1.8"/>
        <path d="M8 28h3m22 0h3" stroke="#f29437" stroke-width="2.4"/>
      </g>
    </svg>

    <svg v-if="version === 5" class="worker" viewBox="185 0 1230 1272" aria-hidden="true">
      <defs>
        <clipPath :id="clip">
          <path d="M185 0H1415V935Q1320 1220 843 1258Q340 1290 185 1260Z"/>
        </clipPath>
      </defs>
      <image :href="original" width="3483" height="1524" :clip-path="'url(#' + clip + ')'" />
    </svg>
    <span aria-hidden="true">装点猫</span>
  </div>
</template>

<script setup lang="ts">
import { useId } from 'vue';
import original from '../login/art/logo.png';
import peek from '../login/art/peek.png';
import plush from '@/pages/login/airy.png';
defineProps<{ version: number }>();
const clip = 'mask-' + useId();
const face = 'M562 499Q575 475 646 395Q665 362 804 371Q858 373 870 470Q922 470 970 494Q1040 475 1117 512Q1118 620 1062 701L1055 696Q1065 746 1058 823L1140 846Q1092 854 1076 879Q1080 896 1116 906Q986 1024 779 1026Q562 1026 440 904Q475 898 480 877Q472 854 411 845L497 822Q493 769 498 707L489 714Q440 648 429 526Q490 493 562 499Z';
</script>

<style scoped>
.lockup {
  position: relative;
  width: 88px;
  height: 52px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  white-space: nowrap;
  font: var(--td-font-title-medium);
  color: #16395d;
}
.face { width: 36px; flex: none; }
.plush { width: 37px; }
.mark-2 { color: #17263c; }
.mark-3 { justify-content: center; align-items: flex-end; padding-bottom: 1px; }
.peek { position: absolute; width: 35px; top: -1px; }
.paws { position: absolute; z-index: 2; width: 48px; top: 20px; }
.mark-3 span, .mark-5 span {
  color: white;
  background: #275584;
  text-align: center;
  border-radius: var(--td-radius-large);
  position: relative;
}
.mark-3 span {
  width: 78px;
  height: 28px;
  padding-top: 3px;
  letter-spacing: .2em;
  text-indent: .2em;
}
.mark-4 { color: #16549b; }
.outline { width: 34px; }
.mark-5 .worker { position: absolute; width: 39px; left: -1px; z-index: 1; }
.mark-5 span {
  margin-left: auto;
  padding: 3px 6px 3px 13px;
  font: var(--td-font-title-small);
  border-radius: var(--td-radius-medium);
}
</style>
