const MAX_LENGTH = 255;

/** The accepted types and the extensions of each one, the usual one first. */
export const ATTACHMENT_TYPES: Record<string, string[]> = {
  'application/pdf': ['.pdf'],
  'image/jpeg': ['.jpg', '.jpeg'],
  'image/png': ['.png'],
};

/**
 * The name to show and to download with: one line, and with an extension that
 * matches the real type, so a renamed file can't pass for another kind.
 */
export function attachmentName(original: string, contentType: string): string {
  const extensions = ATTACHMENT_TYPES[contentType] ?? [];
  const clean = original.replace(/\p{Cc}/gu, '').trim() || 'comprobante';
  const current = extensions.find((extension) =>
    clean.toLowerCase().endsWith(extension),
  );
  const extension = current ?? extensions[0] ?? '';
  const base = current ? clean.slice(0, -current.length) : clean;
  return base.slice(0, MAX_LENGTH - extension.length) + extension;
}
