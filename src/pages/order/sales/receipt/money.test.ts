import { expect, it } from 'vitest';
import { cents, money } from './money';

it('keeps exact totals through the last order cent, including large sales', () => {
  expect(cents('0.10') + cents('.2')).toBe(cents('0.30'));
  expect(cents('100.00') - cents('20') - cents('30.01') - cents('50')).toBe(-1n);
  expect(money(cents('99999999999999.99') - cents('.01'))).toBe('¥ 99,999,999,999,999.98');
  expect(money(cents(''))).toBe('¥ 0.00');
  expect(cents('.')).toBe(0n);
});
