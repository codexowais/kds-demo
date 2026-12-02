import crypto from 'node:crypto';

/**
 * Computes sig = base64url(HMAC-SHA256(tenant_id:table_id, table.qr_secret)) truncated to 16 chars.
 */
export function signTableQr(tenantId: string, tableId: string, qrSecret: string): string {
  return crypto
    .createHmac('sha256', qrSecret)
    .update(`${tenantId}:${tableId}`)
    .digest('base64url')
    .slice(0, 16);
}

/**
 * Constant-time verification of table QR signature.
 */
export function verifyTableQr(
  tenantId: string,
  tableId: string,
  qrSecret: string,
  sig: string | null | undefined
): boolean {
  if (!sig || typeof sig !== 'string' || sig.length !== 16) {
    return false;
  }
  const expected = signTableQr(tenantId, tableId, qrSecret);
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(sig, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}
