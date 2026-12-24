import { describe, expect, it, vi } from 'vitest';

import { request } from './http';
import { resolveSlabPublishTargetStatus, restoreSupplySlabs } from './slabs';

describe('resolveSlabPublishTargetStatus', () => {
  it('keeps products published from the warehouse tab in the warehouse', () => {
    expect(resolveSlabPublishTargetStatus('warehouse')).toBe('warehouse');
  });

  it('keeps products published from the selling tab in selling', () => {
    expect(resolveSlabPublishTargetStatus('selling')).toBe('selling');
  });

  it('falls back to the warehouse when publishing is unavailable for the current tab', () => {
    expect(resolveSlabPublishTargetStatus('recycle')).toBe('warehouse');
  });
});

vi.mock('./http', async (original) => ({ ...(await original<typeof import('./http')>()), request: vi.fn() }));

describe('供应链大板放回结果', () => {
  it('仅有库存的大板计入放回成功数量', async () => {
    const result = {
      total: 2,
      successCount: 1,
      failureCount: 1,
      failures: [{ id: 2, code: 'MOVED_TO_SOLD_OUT', reason: '库存为 0，已转入已售完' }],
    };
    vi.mocked(request).mockResolvedValueOnce(result);
    expect(await restoreSupplySlabs([1, 2], true)).toEqual(result);
    expect(request).toHaveBeenLastCalledWith('/admin/slabs/source-recovery', {
      method: 'POST',
      body: JSON.stringify({ ids: [1, 2], allowSoldOut: true }),
    });
  });

  it('请求中断或返回了无关商品时，提示核对结果，不声称操作成功或失败', async () => {
    vi.mocked(request).mockRejectedValueOnce(new Error('timeout')).mockResolvedValueOnce({
      total: 1, successCount: 0, failureCount: 1,
      failures: [{ id: 7, code: 'MOVED_TO_SOLD_OUT', reason: '转入已售完' }],
    });
    for (let i = 0; i < 2; i++) {
      expect(await restoreSupplySlabs([1], false)).toMatchObject({
        total: 1, successCount: 0, failureCount: 0, failures: [{ id: 1, code: 'UNKNOWN' }],
      });
    }
  });
});
