import QRCode from "qrcode";

/*
 * QR generator
 * ------------------------------------------------------------
 * Install once:   npm i qrcode   &&   npm i -D @types/qrcode
 *
 * - generateQrDataUrl(text)      -> any text as a PNG data URL
 * - buildZatcaTlvBase64(input)   -> ZATCA (Saudi e-invoice) TLV payload, base64
 * - generateZatcaQr(input)       -> ZATCA QR as a PNG data URL
 */

const encoder = new TextEncoder();

export interface ZatcaQrInput {
  sellerName: string;     // tag 1
  vatNumber: string;      // tag 2
  timestamp: string;      // tag 3  ISO 8601, e.g. 2026-02-01T14:27:54Z
  totalWithVat: number;   // tag 4  invoice total (incl. VAT)
  vatAmount: number;      // tag 5  VAT total
}

const tlv = (tag: number, value: string): Uint8Array => {
  const bytes = encoder.encode(value);
  if (bytes.length > 255) {
    throw new Error(`QR field ${tag} is longer than 255 bytes.`);
  }
  const out = new Uint8Array(2 + bytes.length);
  out[0] = tag;
  out[1] = bytes.length;
  out.set(bytes, 2);
  return out;
};

const toBase64 = (bytes: Uint8Array) => {
  let binary = "";
  bytes.forEach((b) => (binary += String.fromCharCode(b)));
  return btoa(binary);
};

/** "2026-02-01 14:27:54" -> "2026-02-01T14:27:54Z" (already ISO values pass through). */
export const toZatcaTimestamp = (value: string) =>
  /T/.test(value) ? value : `${value.trim().replace(" ", "T")}Z`;

export const buildZatcaTlvBase64 = (input: ZatcaQrInput): string => {
  const parts = [
    tlv(1, input.sellerName),
    tlv(2, input.vatNumber),
    tlv(3, toZatcaTimestamp(input.timestamp)),
    tlv(4, Number(input.totalWithVat || 0).toFixed(2)),
    tlv(5, Number(input.vatAmount || 0).toFixed(2)),
  ];

  const merged = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let offset = 0;
  parts.forEach((p) => {
    merged.set(p, offset);
    offset += p.length;
  });

  return toBase64(merged);
};

export const generateQrDataUrl = (text: string, size = 300): Promise<string> =>
  QRCode.toDataURL(text, {
    errorCorrectionLevel: "M",
    margin: 0,
    width: size,
  });

export const generateZatcaQr = (
  input: ZatcaQrInput,
  size = 300
): Promise<string> => generateQrDataUrl(buildZatcaTlvBase64(input), size);