<template>
  <div class="switch-heading">
    <t-icon v-if="[1,2,4].includes(version)" name="swap" aria-hidden="true" />
    切换身份
    <svg v-if="version === 3" class="cityscape" viewBox="0 0 204 62" fill="none" aria-hidden="true">
      <circle cx="137" cy="40" r="34" fill="#699fff" opacity=".3"/>
      <path fill="#8fb8ff" opacity=".28" d="M4 62V52H17V44H26V34H47V53H83V27H103V39H126V30H147V38H176V21H192V45H204V62Z"/>
      <g stroke="#aecfff" stroke-linejoin="round">
        <path fill="#3062bb" d="M20 62V51L40 43L60 51V62M52 62V26L74 16L91 26V62M74 16V62M118 62V23L146 11L164 24V62M146 11V62M177 62V43L193 37L205 43"/>
        <path d="M58 31L68 27M58 37L68 33M58 43L68 39M124 28L139 22M124 34L139 28M124 40L139 34M153 23V39M158 27V41"/>
        <path fill="#22488c" d="M82 62V42H111V62M90 49H103M90 55H103M129 62V49L144 43L161 49V62M161 49H174V62M36 62V55H44V62"/>
      </g>
      <path d="M34 19h6m-3-3v6m68-10h4m-2-2v4m77-5h6m-3-3v6" stroke="white" />
    </svg>
    <template v-if="version === 5">
      <svg class="clouds" viewBox="0 0 200 58" aria-hidden="true">
        <path d="M0 58Q12 43 35 48Q46 21 77 35Q98 14 130 33Q165 4 200 55V58Z" fill="#fff" opacity=".62" />
        <path d="M58 58Q74 41 95 46Q116 32 141 47Q161 24 180 39Q190 35 200 58Z" fill="#fff" />
      </svg>
      <svg class="peek" viewBox="834 198 378 348" aria-hidden="true">
      <defs>
        <clipPath :id="clip">
          <path d="M919 282Q936 229 979 219Q984 204 1003 208L1007 213Q1074 212 1089 270Q1109 274 1125 284
          Q1179 274 1190 297Q1202 334 1170 387Q1177 419 1169 445L1202 455Q1196 462 1175 476L1197 489
          Q1130 544 1029 547Q928 548 852 489L875 475L844 455L879 444Q873 416 880 390Q837 320 852 294Q871 276 919 282Z" />
        </clipPath>
      </defs>
      <image :href="plush" width="1536" height="1024" :clip-path="'url(#' + clip + ')'" />
    </svg>
    </template>
  </div>
</template>

<script setup lang="ts">
import { useId } from 'vue';
import plush from '@/pages/login/airy.png';
const clip = 'cat-' + useId();
defineProps<{ version: number }>();
</script>
