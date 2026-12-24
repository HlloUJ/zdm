import { describe, expect, it } from 'vitest';
import { finishedStockActions, supplyProductAvailable, supplyStockActions } from './finishedStockActions';

describe('supply sold-out actions', () => {
  it('permits only editing while every active SKU is unavailable', () => {
    const available = supplyProductAvailable({ stock: 0, variants: [{}, { allowOversell: false }] });
    expect(available).toBe(false);
    expect(supplyStockActions('soldOut', available).map((item) => item.id)).toEqual(['edit']);
  });

  it('exposes manual recovery for positive stock or a single enabled SKU', () => {
    for (const available of [
      supplyProductAvailable({ stock: 1, variants: [{}] }),
      supplyProductAvailable({ stock: 0, variants: [{}, { allowOversell: true }] }),
    ]) {
      expect(supplyStockActions('soldOut', available).map((item) => item.id)).toEqual(['edit', 'restore', 'shelf']);
    }
    expect(supplyStockActions('recycle', false)).toBe(finishedStockActions.recycle);
    expect(finishedStockActions.soldOut.map((item) => item.id)).toEqual(['detail']);
  });
});
