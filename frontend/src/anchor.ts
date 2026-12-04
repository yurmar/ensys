/** Якорь блока из админки: без «#» и пробелов, иначе значение по умолчанию. */
export function anchorId(value: unknown, fallback: string): string {
  const v = String(value ?? '').trim().replace(/^#/, '').replace(/\s+/g, '-');
  return v || fallback;
}
