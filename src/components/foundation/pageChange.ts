import type { PageInfo } from 'tdesign-vue-next';

// TDesign keeps the current page or clamps it to the new last page on a size change.
export function normalizePageChange(info: PageInfo, previousPageSize: number | undefined): PageInfo {
  return previousPageSize !== undefined && info.pageSize !== previousPageSize ? { ...info, current: 1 } : info;
}
