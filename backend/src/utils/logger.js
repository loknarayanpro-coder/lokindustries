const SECRET_KEYS = /api[-_]?key|authorization|password|token|secret|cookie/i;

export function sanitizeForLog(value) {
  if (!value || typeof value !== 'object') return value;
  if (value instanceof Error) {
    return { name: value.name, message: value.message };
  }
  const clean = Array.isArray(value) ? [] : {};
  for (const [key, val] of Object.entries(value)) {
    if (SECRET_KEYS.test(key)) {
      clean[key] = '[REDACTED]';
    } else if (val && typeof val === 'object') {
      clean[key] = sanitizeForLog(val);
    } else {
      clean[key] = val;
    }
  }
  return clean;
}

export const logger = {
  info(msg, meta) {
    if (meta) console.log(`[INFO] ${msg}`, sanitizeForLog(meta));
    else console.log(`[INFO] ${msg}`);
  },
  warn(msg, meta) {
    if (meta) console.warn(`[WARN] ${msg}`, sanitizeForLog(meta));
    else console.warn(`[WARN] ${msg}`);
  },
  error(msg, meta) {
    if (meta) console.error(`[ERROR] ${msg}`, sanitizeForLog(meta));
    else console.error(`[ERROR] ${msg}`);
  },
};
