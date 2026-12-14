<template>
  <main :class="['scene', theme]" :key="theme">
    <div v-if="theme === 'day'" class="room" aria-hidden="true"></div>
    <header v-if="theme !== 'night'" class="signature">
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
    <section class="entry" aria-label="登录">
      <img v-if="theme === 'night'" class="full-logo" :src="logo" alt="装点猫" />
      <div class="greeting">
        <h1>欢迎登录<Paw v-if="theme === 'day' || theme === 'print'" class="accent" /></h1>
        <h2>装点猫管理后台</h2>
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
import { onBeforeUnmount, ref } from 'vue';
import LoginForm from './LoginForm.vue';
import Paw from './Paw.vue';
import logo from './art/logo.png';

const themes = ['day', 'toy', 'night', 'print', 'peek'];
const read = () => themes[Number(location.hash.slice(1)) - 1] ?? themes[0];
const theme = ref(read());
function change() { theme.value = read(); window.scrollTo(0, 0); }
function select(e: KeyboardEvent) {
  if (e.target instanceof HTMLInputElement || e.altKey || e.metaKey || e.ctrlKey) return;
  if (e.key === 'Escape') { location.href = './index.html'; return; }
  const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
  if (step) location.hash = String((themes.indexOf(theme.value) + step + 5) % 5 + 1);
}
window.addEventListener('hashchange', change);
window.addEventListener('keydown', select);
onBeforeUnmount(() => {
  window.removeEventListener('hashchange', change);
  window.removeEventListener('keydown', select);
});
</script>
