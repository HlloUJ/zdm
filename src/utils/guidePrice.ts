// Match decimal HALF_UP on the server, including half-cent results such as 10.25 × 2.5.
export const guideAmount = (cost: number, coefficient: number) =>
  Math.round((Math.round(cost * 100) * Math.round(coefficient * 10000)) / 10000) / 100;
