// The order's DECIMAL(16,2) range exceeds Number.MAX_SAFE_INTEGER in cents.
export function cents(amount: string): bigint {
  const text = String(amount ?? '');
  if (!/^-?\d*(?:\.\d{0,2})?$/.test(text)) return 0n;
  const [whole, fraction = ''] = text.split('.');
  return BigInt(whole + fraction.padEnd(2, '0'));
}

export function money(value: bigint): string {
  const absolute = value < 0n ? -value : value;
  return '¥ ' + (value < 0n ? '-' : '') + (absolute / 100n).toLocaleString('zh-CN') + '.' +
    (absolute % 100n).toString().padStart(2, '0');
}
