import { describe, expect, it, vi } from 'vitest';
import { ApiError, request } from './http';
import { recoverSupplyProducts } from './productAllBatchShelf';

vi.mock('./http', async (original) => ({ ...(await original<typeof import('./http')>()), request: vi.fn() }));

describe('supply recovery receipts', () => {
  const submit = () => recoverSupplyProducts('finished-products', [18, 21, 34], 'recycle', 'warehouse');

  it('reports a committed sold-out transfer separately from an execution failure', async () => {
    const result = {
      total: 3, successCount: 1, failureCount: 2,
      failures: [
        { id: 21, code: 'MOVED_TO_SOLD_OUT', reason: '已转入已售完' },
        { id: 34, code: 'EXECUTION_FAILED', reason: '系统异常' },
      ],
    };
    vi.mocked(request).mockResolvedValueOnce(result);
    expect(await submit()).toEqual(result);
    expect(request).toHaveBeenCalledWith('/admin/finished-products/source-recovery', {
      method: 'POST', body: JSON.stringify({ ids: [18, 21, 34], source: 'recycle', target: 'warehouse' }),
    });
  });

  it('retains every affected ID for access errors, lost responses and incomplete replies', async () => {
    vi.mocked(request).mockRejectedValueOnce(new ApiError('无权操作', 403))
      .mockRejectedValueOnce(new TypeError('network'))
      .mockResolvedValueOnce({ total: 3, successCount: 1, failureCount: 2, failures: [] });
    const rejected = await submit();
    expect(rejected.failureCount).toBe(3);
    expect(rejected.failures.map((item) => item.reason)).toEqual(['无权操作', '无权操作', '无权操作']);
    for (const unknown of [await submit(), await submit()]) {
      expect(unknown.successCount).toBe(0);
      expect(unknown.failureCount).toBe(0);
      expect(unknown.failures.map((item) => item.id)).toEqual([18, 21, 34]);
      expect(unknown.failures.every((item) => item.code === 'UNKNOWN')).toBe(true);
    }
  });
});
