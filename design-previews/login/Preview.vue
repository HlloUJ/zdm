<template>
  <StoneLoginScene v-if="theme === 'stone'">
    <LoginForm />
  </StoneLoginScene>
  <main v-else :class="['scene', theme, { lounge: scenePhoto }]" :key="theme">
    <div v-if="theme === 'day'" class="room" aria-hidden="true"></div>
    <header v-if="['day','toy','print','peek','loft'].includes(theme) || scenePhoto" class="signature">
      <span class="wordmark" role="img" aria-label="装点猫"></span>
      <span>管理后台</span>
    </header>
    <aside v-if="theme === 'print'" class="poster" aria-hidden="true">
      <svg viewBox="0 0 600 760" preserveAspectRatio="xMidYMid meet">
        <path fill="#ffbd43" d="M58 754V330a242 242 0 1 1 484 0v424Z"/>
        <path stroke="#ffe2a2" fill="none" stroke-width="2" d="M72 750V330a228 228 0 1 1 456 0v420"/>
        <g fill="#fff8e8">
          <path id="glint" d="M0 -42Q4 -5 34 0Q4 5 0 42Q-4 5 -34 0Q-4 -5 0 -42Z" transform="translate(83 179)"/>
          <use href="#glint" transform="translate(438 29) scale(.66)"/>
          <use href="#glint" transform="translate(450 306) scale(.44)"/>
        </g>
        <g stroke="#245384" stroke-linecap="round" stroke-width="8">
          <path d="M378 226l12 -29M405 243l29 -23M422 266l26 -7"/>
        </g>
        <ellipse cx="302" cy="640" rx="173" ry="16" fill="#ed902e"/>
        <svg x="114" y="180" width="372" height="466" viewBox="192 0 1218 1524">
          <image :href="logo" width="3483" height="1524" />
        </svg>
        <path fill="#245384" d="M0 683h600v77H0z"/>
        <path v-for="n in 10" :key="n" fill="#fff5de" :d="'M'+(n*60-60)+' 683h30v30h-30zm30 30h30v30h-30z'"/>
      </svg>
    </aside>
    <div v-if="theme === 'press'" class="artwork" aria-hidden="true">
      <svg viewBox="0 0 640 820" preserveAspectRatio="xMidYMid slice">
        <defs>
          <pattern id="dots" width="14" height="14" patternUnits="userSpaceOnUse" patternTransform="rotate(22)">
            <circle cx="6" cy="6" r="4.5" fill="#241912"/>
          </pattern>
          <filter id="die-cut" x="-20%" y="-20%" width="140%" height="140%">
            <feMorphology operator="dilate" radius="11" in="SourceAlpha" result="outline"/>
            <feFlood flood-color="#fffae9"/>
            <feComposite in2="outline" operator="in"/>
            <feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge>
          </filter>
        </defs>
        <circle cx="245" cy="480" r="357" fill="url(#dots)"/>
        <g fill="#faff55">
          <path d="M-20 30L154 172 90 173 194 309 -12 149 64 153Z"/>
          <path d="M498 266L543 101 595 129ZM542 299L650 224V269Z"/>
        </g>
        <g transform="rotate(-12 290 540)" filter="url(#die-cut)">
          <svg x="-65" y="76" width="673" height="842" viewBox="192 0 1218 1524">
            <image :href="logo" width="3483" height="1524"/>
          </svg>
        </g>
      </svg>
    </div>
    <div v-else-if="['loft', 'pixel', 'ink', 'plan', 'paper', 'porcelain'].includes(theme)" class="artwork" aria-hidden="true"></div>
    <div v-else-if="scenePhoto" class="lounge-photo" aria-hidden="true">
      <img class="wall" :src="scenePhoto" alt="" />
      <img class="room-photo" :src="scenePhoto" alt="" />
    </div>
    <section class="entry" aria-label="登录">
      <img v-if="theme === 'night' || theme === 'pure'" class="full-logo" :src="logo" alt="装点猫" />
      <div class="greeting">
        <span v-if="['pixel', 'plan', 'paper', 'porcelain'].includes(theme)" class="wordmark" role="img" aria-label="装点猫"></span>
        <img v-if="theme === 'folio'" class="hello-cat" src="./art/peek.png" alt="" />
        <svg v-if="theme === 'tide'" class="edge-cat" viewBox="192 0 1218 1524" aria-hidden="true">
          <image :href="logo" width="3483" height="1524" />
        </svg>
        <h1>欢迎登录<Paw v-if="theme === 'day' || theme === 'print'" class="accent" /></h1>
        <h2>装点猫管理后台</h2>
        <span v-if="theme === 'ink'" class="seal" aria-hidden="true"><Paw /></span>
        <span v-if="theme === 'press'" class="print-mark" aria-hidden="true"><Paw /></span>
      </div>
      <div v-if="theme === 'peek'" class="kitten"><img src="./art/peek.png" alt="" /></div>
      <LoginForm />
    </section>
    <div class="trail" aria-hidden="true" v-if="theme === 'peek'">
      <Paw v-for="n in 6" :key="n" />
    </div>
  </main>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue';
import LoginForm from './LoginForm.vue';
import Paw from './Paw.vue';
import logo from '@/pages/login/logo.png';
import sunroom from './art/sunroom.png';
import StoneLoginScene from '@/pages/login/StoneLoginScene.vue';
import { versions } from './versions.mjs';

const themes = versions.map(({ id }) => id);
const read = () => themes[Number(location.hash.slice(1)) - 1] ?? themes[0];
const theme = ref(read());
const scenePhoto = computed(() => theme.value === 'sunroom' ? sunroom : undefined);
function change() { theme.value = read(); window.scrollTo(0, 0); }
function select(e: KeyboardEvent) {
  if (e.target instanceof HTMLInputElement || e.altKey || e.metaKey || e.ctrlKey) return;
  if (e.key === 'Escape') { location.href = './index.html'; return; }
  const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
  // 连续按键时，地址栏可能先于 hashchange 和视图更新。
  if (step) location.hash = String((themes.indexOf(read()) + step + themes.length) % themes.length + 1);
}
window.addEventListener('hashchange', change);
window.addEventListener('keydown', select);
onBeforeUnmount(() => {
  window.removeEventListener('hashchange', change);
  window.removeEventListener('keydown', select);
});
</script>
