/** Her türden hatayı (Error, yerel modül hatası, düz nesne) okunabilir metne çevirir. */
export function errorText(e: unknown): string {
  if (e == null) return 'bilinmeyen hata';
  if (typeof e === 'string') return e;
  if (e instanceof Error) {
    const code = (e as { code?: unknown }).code;
    return code ? `${e.message} [${String(code)}]` : e.message;
  }
  if (typeof e === 'object') {
    const o = e as Record<string, unknown>;
    const msg = o.message ?? o.error ?? o.reason ?? o.msg;
    const code = o.code;
    if (typeof msg === 'string') return code ? `${msg} [${String(code)}]` : msg;
    try {
      return JSON.stringify(e).slice(0, 300);
    } catch {
      return Object.prototype.toString.call(e);
    }
  }
  return String(e);
}
