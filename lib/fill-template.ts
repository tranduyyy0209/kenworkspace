/** Replace all `{key}` placeholders (JS `replace` only hits the first match). */
export function fillTemplate(
  template: string,
  vars: Record<string, string | number>,
): string {
  let out = template;
  for (const [key, val] of Object.entries(vars)) {
    const token = `{${key}}`;
    out = out.split(token).join(String(val));
  }
  return out;
}
