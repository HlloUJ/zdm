<template>
  <div class="account" :class="'account-'+version">
    <div class="notice">
      <t-button data-button-control="notification-indicator" shape="square" variant="text" aria-label="消息通知">
        <t-icon name="notification" />
      </t-button>
    </div>
    <div class="person">
      <svg v-if="version===2" class="city" viewBox="0 0 78 44" fill="none" aria-hidden="true">
        <path d="M0 44V34H12V23H26V31H37V16H58V27H69V21H78V44Z" fill="#cbdeff"/>
        <g stroke="#83acf0" stroke-linejoin="round">
          <path d="M9 44V35L22 28L35 35V44M33 34V15L45 9L55 15V44M45 10V44M51 44V27L64 21L76 28V44M64 21V44"/>
          <path d="M37 19L41 17M37 23L41 21M37 27L41 25M55 31L60 29M55 35L60 33M16 44V38H22V44"/>
        </g>
      </svg>
      <span class="name">{{ name }}</span>
      <t-tag v-if="version===1" size="small" theme="primary" variant="light">{{ role }}</t-tag>
      <span v-else class="role"><t-icon v-if="version===4" name="user-safety" />{{ role }}</span>
      <svg v-if="version===5" class="paw" viewBox="0 0 46 42" fill="currentColor" aria-hidden="true">
        <ellipse cx="7" cy="18" rx="4" ry="6" transform="rotate(-28 7 18)"/>
        <ellipse cx="16" cy="9" rx="4.5" ry="6.5" transform="rotate(-14 16 9)"/>
        <ellipse cx="29" cy="9" rx="4.5" ry="6.5" transform="rotate(14 29 9)"/>
        <ellipse cx="39" cy="18" rx="4" ry="6" transform="rotate(28 39 18)"/>
        <path d="M9 33Q9 28 16 22C20 17 26 17 30 22Q37 28 37 33Q36 40 29 38Q23 36 17 38Q10 40 9 33"/>
      </svg>
    </div>
    <t-button data-loading-button :variant="version===4?'outline':'text'" :theme="version===1?'primary':'default'" :loading="loading" :disabled="disabled" @click="$emit('logout')">
      <template #icon><t-icon name="logout" /></template>
      退出登录
    </t-button>
  </div>
</template>

<script setup lang="ts">
defineProps<{version:number;name:string;role:string;loading:boolean;disabled:boolean}>();
defineEmits<{logout:[]}>();
</script>

<style scoped>
.account,.person,.notice,.role { display:flex; align-items:center; }
.account { color:var(--td-text-color-primary); gap:16px; }
.person { gap:10px; position:relative; }
.name { font:var(--td-font-mark-medium); max-width:132px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.role { font:var(--td-font-body-small); color:var(--td-text-color-secondary); white-space:nowrap; }
.notice { justify-content:center; }
.account-1 .person { padding-inline:18px; border-inline:1px solid var(--td-component-border); }
.account-1 { gap:10px; }
.account-2 .person { align-items:flex-start; flex-direction:column; justify-content:center; gap:0; padding:0 74px 0 14px; height:48px; min-width:138px; border-radius:var(--td-radius-large); background:linear-gradient(110deg,#f1f6ff,#deebff); overflow:hidden; color:#113e82; }
.account-2 .role { color:#416090; }
.city { position:absolute; right:0; bottom:0; width:72px; }
.account-3 { background:#173462; padding:4px 6px 4px 8px; border-radius:var(--td-radius-large); color:white; gap:10px; }
.account-3 .person { border-inline:1px solid rgb(255 255 255 / 28%); padding-inline:16px; }
.account-3 .role { color:#c6dcff; }
.account-3 .notice,.account-3 > .t-button { --td-text-color-primary:white; --td-bg-color-container-hover:#315480; --td-bg-color-container-active:#0c244f; }
.account-4 .person { gap:8px; }
.account-4 .role { color:#85500b; background:#fff4dd; border:1px solid #f3d6a0; padding:2px 9px 2px 6px; gap:4px; border-radius:var(--td-radius-round); font:var(--td-font-mark-small); }
.account-4 .name { font:var(--td-font-title-medium); }
.account-4 .notice { border-right:1px solid var(--td-component-border); padding-right:14px; }
.account-5 { gap:12px; }
.account-5 .person { padding:0 16px 0 42px; border-radius:24px; height:38px; gap:10px; color:#163861; background:#eef5ff; }
.paw { position:absolute; left:11px; width:22px; color:#f09339; transform:rotate(-16deg); }
.account-5 .role { padding-left:10px; border-left:1px solid #bbcde4; color:#395a83; }
</style>
