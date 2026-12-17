<script setup lang="ts">
import { computed } from 'vue';
import { CheckCircleFilledIcon, ErrorCircleFilledIcon, DeleteIcon, SecuredIcon, TimeIcon, ChevronDownIcon, Shop1Icon } from 'tdesign-icons-vue-next';

const props = defineProps<{ variant:number; after:boolean; state:'pending'|'done'|'attention' }>();
const progress = computed(() => ({
  pending: ['剩下的由系统自动处理', '你可以关闭此窗口，无需等待。'],
  done: ['清理已完成', '你可以关闭此窗口，无需其他操作。'],
  attention: ['还有事项需要人工核查', '请联系管理员核对，无需再次删除。'],
})[props.state]);
const shared = '共享商品、库存和其他门店的数据不受影响。';
const account = '本店关联的 1 个账号会保留。';
const risk = '删除后，无法在系统中恢复这家门店。';
const tone = computed(() => !props.after ? 'danger' : props.state==='attention' ? 'attention' : 'success');
</script>

<template>
  <div class="notice" :class="[tone,'v'+variant]">
    <template v-if="variant===1">
      <div class="headline">
        <component :is="after ? CheckCircleFilledIcon : ErrorCircleFilledIcon" size="22px" class="accent" />
        <strong>{{ after ? '本店的经营数据已清理。' : '门店及其经营数据一旦删除，无法在系统中恢复。' }}</strong>
      </div>
      <div class="lines">
        <p v-if="after"><b>后续处理</b><span>{{ progress[0] }}。{{ progress[1] }}</span></p>
        <p v-else><b>关联账号</b><span>保留 1 个账号，不会随门店一起删除。</span></p>
        <p><b>不受影响</b><span>共享商品、库存和其他门店的数据。</span></p>
      </div>
    </template>

    <template v-else-if="variant===2">
      <div class="point">
        <component :is="after ? CheckCircleFilledIcon : DeleteIcon" size="22px" :class="after?'good':'bad'" />
        <div><strong>{{ after ? '已清理本店的经营数据' : '将删除门店和本店的经营数据' }}</strong>
        <p>{{ after ? '这家门店已从“已归档”列表移除。' : risk }}</p></div>
      </div>
      <div class="point">
        <SecuredIcon size="22px" class="good"/>
        <div><strong>{{ after ? '保留的内容' : '将保留以下内容' }}</strong>
        <p>{{ after ? '共享商品、库存和其他门店的数据。' : '1 个关联账号、共享商品、库存和其他门店的数据。' }}</p></div>
      </div>
      <div v-if="after" class="point">
        <TimeIcon size="22px" class="accent"/>
        <div><strong>{{ progress[0] }}</strong><p>{{ progress[1] }}</p></div>
      </div>
    </template>

    <template v-else-if="variant===3">
      <div class="sheet">
        <div><span>本店经营数据</span><b :class="after?'good':'bad'">{{ after ? '已清理' : '将删除' }}</b></div>
        <div v-if="!after"><span>关联账号（1 个）</span><b>保留</b></div>
        <div><span>共享商品及库存</span><b>保留</b></div>
        <div><span>其他门店的数据</span><b>不受影响</b></div>
      </div>
      <div class="note"><component :is="after ? TimeIcon : ErrorCircleFilledIcon" size="18px" class="accent" />
        <span>{{ after ? progress.join('。') : risk }}</span>
      </div>
    </template>

    <template v-else-if="variant===4">
      <div class="answer">
        <strong>{{ after ? '哪些内容已删除？' : '以后还能恢复运营吗？' }}</strong>
        <p>{{ after ? '门店已从“已归档”列表移除，本店经营数据已清理。' : '不能。门店和本店的经营数据都会被删除。' }}</p>
      </div>
      <div class="answer" v-if="!after"><strong>关联账号也会被删除吗？</strong><p>不会。{{ account }}</p></div>
      <div class="answer"><strong>会影响其他门店吗？</strong><p>不会。{{ shared }}</p></div>
      <div class="answer" v-if="after"><strong>我还要做什么？</strong><p>{{ progress[0] }}。{{ progress[1] }}</p></div>
    </template>

    <template v-else>
      <div class="focus">
        <component :is="after ? CheckCircleFilledIcon : Shop1Icon" size="42px" :class="after?'good':'bad'" />
        <strong>{{ after ? '本店经营数据已清理' : '删除后无法恢复运营' }}</strong>
        <p>{{ after ? progress.join('。') : '本店的经营数据将被删除，1 个关联账号会保留。' }}</p>
      </div>
      <p class="common">{{ shared }}</p>
    </template>

    <details>
      <summary><ChevronDownIcon size="16px"/>查看其他保留说明</summary>
      <div class="extra">
        <p>平台保留必要的安全记录和门店删除记录。</p>
        <p>仍在使用的图片和视频会保留，其他文件按平台规则处理。</p>
        <p>本次删除不清理备份，也无法保证删除所有离线副本。</p>
      </div>
    </details>
  </div>
</template>

<style scoped>
.notice {color:var(--td-text-color-secondary);font:var(--td-font-body-medium);overflow-wrap:anywhere}
strong,b {color:var(--td-text-color-primary);font-weight:600}
.danger {--ink:var(--td-error-color);--fill:var(--td-error-color-1)}
.success {--ink:var(--td-success-color);--fill:var(--td-success-color-1)}
.attention {--ink:var(--td-warning-color);--fill:var(--td-warning-color-1)}
.accent {color:var(--ink)}
.good {color:var(--td-success-color-7)}
.bad {color:var(--td-error-color-7)}
svg {flex:none}
.headline,.note,.point {display:flex;align-items:flex-start;gap:10px}
.headline {background:var(--fill);padding:14px 16px;border-radius:var(--td-radius-medium)}
.lines {display:grid;gap:12px;margin-top:20px}
.lines p {display:grid;grid-template-columns:4em 1fr;gap:16px}
.lines b {font-weight:500}
.point {gap:14px}
.point+.point {margin-top:22px}
.point p,.answer p {margin-top:4px}
.sheet {border:1px solid var(--td-component-border);border-radius:var(--td-radius-medium)}
.sheet div {display:flex;justify-content:space-between;gap:8px;padding:10px 16px}
.sheet div+div {border-top:1px solid var(--td-component-stroke)}
.sheet b {font-weight:500}
.note {margin-top:16px;color:var(--td-text-color-primary);gap:8px}
.note svg {margin-top:2px}
.answer+.answer {border-top:1px solid var(--td-component-stroke);margin-top:14px;padding-top:14px}
.focus,.common,.v5 details {text-align:center}
.focus {display:grid;justify-items:center;gap:8px;padding-top:4px}
.focus strong {font:var(--td-font-title-large);margin-top:4px}
.common {margin-top:20px;padding-top:16px;border-top:1px solid var(--td-component-stroke)}
details {margin-top:18px}
summary {display:inline-flex;align-items:center;gap:4px;cursor:pointer;color:var(--td-brand-color);list-style:none}
summary::-webkit-details-marker {display:none}
details[open] svg {transform:rotate(180deg)}
.extra {text-align:left;margin-top:8px;display:grid;gap:4px;font:var(--td-font-body-small)}
.v5 details {margin-top:10px}
</style>
