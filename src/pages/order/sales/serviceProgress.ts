import type { SalesOrderLine, ServiceStatus } from '@/services/storeSalesOrders';
import type { TagProps } from 'tdesign-vue-next';

type ServiceStage = Pick<TagProps, 'theme' | 'color'> & { label: string; filled: number };

// Five milestones, four transitions. Only acceptance and later count toward order fulfillment.
const stages: Record<ServiceStatus, ServiceStage> = {
  not_started: { label: '未开始', theme: 'default', filled: 0 },
  scheduling: { label: '预约中', color: '#6941b8', filled: 1 },
  accepted: { label: '已接单', theme: 'primary', filled: 2 },
  in_progress: { label: '进行中', theme: 'warning', filled: 3 },
  completed: { label: '已完成', theme: 'success', filled: 4 },
};

export const serviceProgress = (line: SalesOrderLine) => stages[line.serviceStatus ?? 'not_started'];
