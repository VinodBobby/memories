export function sanitizeFilename(filename: string, fallback = 'file'): string {
  let sanitized: string;
  try {
    sanitized = Buffer.from(filename, 'utf8').toString('utf8');
  } catch {
    try {
      sanitized = Buffer.from(filename, 'latin1').toString('utf8');
    } catch {
      sanitized = filename;
    }
  }
  sanitized = sanitized.replace(/\uFFFD/g, '');
  sanitized = sanitized.replace(/[\p{Cc}]/gu, '');
  sanitized = sanitized.replace(/[<>:"|?*]/g, '');
  sanitized = sanitized.replace(/['$]/g, '_');
  sanitized = sanitized.trim().replace(/^\.+|\.+$/g, '');
  sanitized = sanitized.replace(/[\s_]+/g, '_');
  if (!sanitized || sanitized.length === 0) {
    sanitized = fallback;
  }
  if (sanitized.length > 200) {
    sanitized = sanitized.substring(0, 200);
  }
  return sanitized;
}
