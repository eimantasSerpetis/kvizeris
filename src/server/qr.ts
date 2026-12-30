import encodeQR from 'qr';

export function renderQrSvg(text: string): string {
  return encodeQR(text, 'svg', { scale: 8, border: 2 });
}
