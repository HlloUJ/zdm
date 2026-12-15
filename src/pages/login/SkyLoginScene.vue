<template>
  <main class="login-wrapper light sky airy">
    <header class="signature">
      <span class="wordmark">装点猫</span>
      <span>管理后台</span>
    </header>
    <div class="sky-art" aria-hidden="true">
      <img :src="scene" alt="" />
    </div>
    <section class="entry" aria-label="登录">
      <div class="greeting">
        <h1>欢迎登录</h1>
        <h2>装点猫管理后台</h2>
      </div>
      <slot />
    </section>
  </main>
</template>

<script setup lang="ts">
import scene from './airy.png';
</script>

<style scoped>
:global(html:has(.login-wrapper.airy)) { overflow-y: auto; scrollbar-gutter: auto; }
.sky {
  --form-width: min(368px, 36vw);
  --form-start: calc(23vw - var(--form-width) / 2);
  background: linear-gradient(to right, #c0defb 65%, #b6d7f7 94%);
  color: #143e69;
  position: relative;
  isolation: isolate;
  display: grid;
  min-height: 100vh;
  min-height: 100svh;
  align-items: center;
  padding-block: 92px;
  overflow: clip;
}
.sky .signature {
  position: absolute;
  left: var(--form-start);
  top: clamp(30px, 5vh, 60px);
  display: flex;
  align-items: center;
  gap: var(--td-comp-margin-m);
  font: var(--td-font-title-medium);
}
.sky .wordmark {
  width: 83px;
  height: 30px;
  margin-block: 3px;
  background: #275584;
  border-radius: 9px;
  color: #fff;
  font: 600 18px/30px "PingFang SC", "Microsoft YaHei", var(--td-font-family);
  letter-spacing: 5px;
  text-indent: 5px;
  text-align: center;
  white-space: nowrap;
}
.sky .entry { width: var(--form-width); margin-left: var(--form-start); }
.sky h1, .sky h2 { font: var(--td-font-headline-large); }
.sky h2 { margin-top: 8px; }
.sky .greeting { margin-bottom: 36px; }

/* 整张照片等比缩放，留白延续到表单背后。只在照片外沿过渡。 */
.sky-art { position: absolute; inset: 0; z-index: -1; pointer-events: none; container-type: size; }
.sky-art img {
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
  max-width: none;
  height: auto;
  mask-image: linear-gradient(to right, transparent, black 30%),
              linear-gradient(transparent, black 4%, black 97%, transparent);
  mask-composite: intersect;
}
@media (max-width: 800px), (max-aspect-ratio: 11/10) {
  .sky { padding: 0 0 68px; align-content: start; justify-items: center; gap: 20px; }
  .sky .signature { display: none; }
  .sky .entry { width: min(368px, 100% - 48px); margin: 0; }
  .sky .greeting { margin-bottom: 26px; }
  .sky h1, .sky h2 { font: var(--td-font-headline-medium); }
  .sky h2 { margin-top: 6px; }
  .sky-art { position: relative; width: min(100%, 544px); aspect-ratio: 1.1; overflow: clip; }
  .sky-art img { width: 150cqh; right: 0; }
}
@media (width > 800px) and (aspect-ratio > 11/10) {
  .sky-art img {
    /* 小桌面要在台灯与验证码按钮之间留出空白。 */
    width: min(150cqh, clamp(100cqw, 120cqw - 196px, 103cqw));
    right: clamp(0px, (100cqw - 150cqh) * .2, 7cqw);
    mask-image: linear-gradient(to right, transparent, black 30%, black 99%, transparent),
                linear-gradient(transparent, black 4%, black 97%, transparent);
  }
}
/* 20 号只收拢宽屏多出的空白。1745 × 860 时左右分别移动 40 和 100px。 */
@media (min-width: 1280px) and (aspect-ratio > 3/2) {
  .sky {
    --extra-space: max(0px, 100vw - max(900px, 150svh) - 105px);
    --form-start: calc(23vw - var(--form-width) / 2 + var(--extra-space) * 4 / 35);
  }
  .sky .sky-art img {
    right: calc(clamp(0px, (100cqw - 150cqh) * .2, 7cqw) + var(--extra-space) * 2 / 7);
  }
}
</style>
