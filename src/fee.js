export const FEE_RATE = 0.05;
// Money maths in whole pesewas so it matches the server exactly (Decimal, ROUND_HALF_UP on the 5% fee).
export const toPesewas = (v) => Math.round(Number(v) * 100);
const feePesewas = (subtotal) => Math.floor((toPesewas(subtotal) * 5 + 50) / 100);
export const feeFor = (subtotal) => feePesewas(subtotal) / 100;
export const totalFor = (subtotal) => (toPesewas(subtotal) + feePesewas(subtotal)) / 100;
