// ============================================================
// QR code — the squares (spec §45.6)
// ============================================================

/** `true` is a dark square; `modules[row][column]`, quiet zone left out. */
export type QrMatrix = readonly (readonly boolean[])[];

/**
 * Encode `payload` at error correction level M. The encoder is loaded here and
 * nowhere else, so only a `qr` chart pays for it.
 */
export async function encodeQr(payload: string): Promise<QrMatrix> {
  const { encode } = await import('uqr');
  return encode(wellFormed(payload), { ecc: 'M', border: 0 }).data;
}

/** A lone surrogate has no UTF-8 form, and the encoder throws on it. */
function wellFormed(text: string): string {
  return text.replace(/\p{Surrogate}/gu, '�');
}
