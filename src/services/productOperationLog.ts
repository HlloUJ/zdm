export interface ProductOperationLogRow {
  id: number;
  subjectName: string;
  subjectId: number;
  subjectCode?: string;
  operationType: string;
  operationSummary: string;
  operatorName: string;
  operatedAt: string;
  operationSource?: string;
  operatorClientCode?: string | null;
  beforeStatus?: string | null;
  afterStatus?: string | null;
  standardReason?: string | null;
  detailReason?: string | null;
}

// The operations audit includes supply-chain actions and historical warehouse receipts.
export function productOperationSourceLabel(
  { operationSource, operatorClientCode }: Pick<ProductOperationLogRow, 'operationSource' | 'operatorClientCode'>,
) {
  switch (operationSource) {
    case 'EXTERNAL_API': return '外部接口';
    case 'SYSTEM': return '系统任务';
    case 'SUPPLY_CHAIN': return '供应链协同系统';
    case 'MANUAL':
      if (operatorClientCode === 'supply-chain') return '供应链协同系统';
      if (operatorClientCode === 'admin') return '运营管理平台';
      return '—';
    default: return operationSource || '—';
  }
}

export const productOperationTypes: Record<string, string> = {
  CREATE: '发布商品',
  SELECT: '放入仓库',
  UPDATE: '编辑商品',
  PRICE_UPDATE: '编辑商品',
  SHELF: '上架',
  OFF_SHELF: '下架',
  RESTORE: '放回仓库',
  RESTORE_WAREHOUSE: '放回仓库',
  RESTORE_RECYCLE: '放回仓库',
  DELETE_TO_RECYCLE: '删除至回收站',
  PHYSICAL_DELETE: '物理删除',
  PURGE: '彻底删除',
  SOLD_OUT: '售完',
  STATUS_UPDATE: '状态变更',
  SOURCE_SHELF: '供应链上架',
};

const fixedSummaries: Record<string, string> = {
  CREATE: '发布商品',
  SELECT: '从选品中心挑选放入本店仓库',
  UPDATE: '编辑商品',
  PRICE_UPDATE: '编辑商品',
  SHELF: '上架商品',
  OFF_SHELF: '下架商品',
  RESTORE: '放回仓库',
  RESTORE_WAREHOUSE: '放回仓库',
  RESTORE_RECYCLE: '放回仓库',
  DELETE_TO_RECYCLE: '删除至回收站',
  PURGE: '彻底删除商品',
  PHYSICAL_DELETE: '物理删除商品',
  SOLD_OUT: '商品售罄',
};

export function finishedProductOperationSummary(
  row: Pick<ProductOperationLogRow, 'operationType' | 'operationSummary'>,
): string {
  return productOperationSummary(row);
}

export function productOperationTypeLabel(type: string): string {
  return productOperationTypes[canonicalProductOperationType(type)] || type;
}

export function canonicalProductOperationType(type: string): string {
  if (type === 'REENTRY' || type === 'SOURCE_SYNC') return 'SOURCE_SHELF';
  if (type === 'PRICE_UPDATE') return 'UPDATE';
  return ['RESTORE_WAREHOUSE', 'RESTORE_RECYCLE'].includes(type) ? 'RESTORE' : type;
}

export function productOperationSummary(
  row: Pick<ProductOperationLogRow, 'operationType' | 'operationSummary'>,
): string {
  return row.operationSummary || fixedSummaries[row.operationType] || productOperationTypeLabel(row.operationType);
}

export function productOperationTypeOptions(types: readonly string[]) {
  return [...new Set(types.map(canonicalProductOperationType))].map((value) => ({
    value,
    label: productOperationTypeLabel(value),
  }));
}

const commonActions = ['UPDATE', 'SHELF', 'OFF_SHELF', 'RESTORE', 'DELETE_TO_RECYCLE', 'PURGE'];
const actionsByClient = {
  'supply-chain': ['CREATE', ...commonActions],
  admin: ['CREATE', ...commonActions, 'SOURCE_SHELF'],
  store: ['SELECT', ...commonActions],
};

export function productLogFilterOptions(client: keyof typeof actionsByClient) {
  return productOperationTypeOptions(actionsByClient[client]);
}

export function productLogTime(value?: string): string {
  return value ? value.replace('T', ' ').slice(0, 16).replaceAll('-', '/') : '—';
}
