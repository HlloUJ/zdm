// Work in cents before division so half-cent and half-hundredth ties match the server.
export function supplyRate(amount: number, cost: number): string {
  return (Math.round((Math.round(amount * 100) * 100) / Math.round(cost * 100)) / 100).toFixed(2);
}
