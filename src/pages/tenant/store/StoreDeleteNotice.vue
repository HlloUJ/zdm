<template>
  <div class="notice">
    <div class="point">
      <CheckCircleFilledIcon v-if="cleanupStatus" size="22px" class="good" aria-hidden="true" />
      <DeleteIcon v-else size="22px" class="bad" aria-hidden="true" />
      <div v-if="cleanupStatus">
        <strong>已清理本店的经营数据</strong>
        <p>这家门店已从“已归档”列表移除。</p>
      </div>
      <div v-else>
        <strong>将删除门店和本店的经营数据</strong>
        <p v-if="accountsToDelete">还将一并删除 {{ accountsToDelete }} 个仅由本店使用的账号。</p>
        <p>删除后，无法在系统中恢复这家门店。</p>
      </div>
    </div>
    <div class="point">
      <SecuredIcon size="22px" class="good" aria-hidden="true" />
      <div>
        <strong>{{ cleanupStatus ? '保留的内容' : '将保留以下内容' }}</strong>
        <p>{{ retainedAccounts ? `${retainedAccounts} 个关联账号、` : '' }}共享商品、库存和其他门店的数据。</p>
      </div>
    </div>
    <div v-if="cleanupStatus" class="point">
      <TimeIcon size="22px" :class="cleanupStatus === 'ATTENTION' ? 'attention' : 'success'" aria-hidden="true" />
      <div role="status">
        <strong>{{ progress[cleanupStatus].title }}</strong>
        <p v-if="refreshFailed">暂时无法更新进度，系统会自动重新查询。</p>
        <p v-else>{{ progress[cleanupStatus].description }}</p>
      </div>
    </div>
    <details>
      <summary><ChevronDownIcon size="16px" aria-hidden="true" />查看其他保留说明</summary>
      <div class="extra">
        <p>平台保留必要的安全记录和门店删除记录。</p>
        <p>仍在使用的图片和视频会保留，其他文件按平台规则处理。</p>
        <p>本次删除不清理备份，也无法保证删除所有离线副本。</p>
      </div>
    </details>
  </div>
</template>

<script setup lang="ts">
import { CheckCircleFilledIcon, ChevronDownIcon, DeleteIcon, SecuredIcon, TimeIcon } from 'tdesign-icons-vue-next';
import type { StoreExitResult } from '@/services/stores';

defineProps<{
  accountsToDelete?: number;
  retainedAccounts?: number;
  cleanupStatus?: StoreExitResult['cleanupStatus'];
  refreshFailed?: boolean;
}>();

const progress = {
  PENDING: { title: '正在处理', description: '你可以关闭此窗口。如需人工核查，下次进入门店管理时会提醒你。' },
  COMPLETE: { title: '清理已完成', description: '你可以关闭此窗口，无需其他操作。' },
  ATTENTION: { title: '还有事项需要人工核查', description: '请联系管理员核对，无需再次删除。' },
};
</script>

<style scoped>
.notice {
  color: var(--td-text-color-secondary);
  font: var(--td-font-body-medium);
  overflow-wrap: anywhere;
}

.point {
  display: flex;
  align-items: flex-start;
  gap: 14px;
}

.point + .point { margin-top: 22px; }
.point p { margin-top: 4px; }
strong { color: var(--td-text-color-primary); font-weight: 600; }
svg { flex: none; }
.good { color: var(--td-success-color-7); }
.bad { color: var(--td-error-color-7); }
.success { color: var(--td-success-color); }
.attention { color: var(--td-warning-color); }
details { margin-top: 18px; }
summary {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  cursor: pointer;
  color: var(--td-brand-color);
  list-style: none;
}

summary::-webkit-details-marker { display: none; }
details[open] svg { transform: rotate(180deg); }
.extra {
  text-align: left;
  margin-top: 8px;
  display: grid;
  gap: 4px;
  font: var(--td-font-body-small);
}
</style>
