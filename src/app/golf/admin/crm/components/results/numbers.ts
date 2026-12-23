/** "45%". A share of nothing is a dash, and a few out of many is "<1%", never 0%. */
export function share(part: number, whole: number): string {
  if (whole <= 0) return '–';
  const percent = Math.min(100, (part / whole) * 100);
  if (percent > 0 && percent < 1) return '<1%';
  return `${percent > 99 && percent < 100 ? 99 : Math.round(percent)}%`;
}

/** "1 coach", "1,204 coaches". */
export const count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;
