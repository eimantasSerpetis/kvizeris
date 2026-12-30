export interface StarterPageData {
  roomCode: string;
  lanUrl: string;
  qrSvg: string;
  questionCount: number;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function renderStarterPage(template: string, data: StarterPageData): string {
  return template
    .replaceAll('__ROOM_CODE__', escapeHtml(data.roomCode))
    .replaceAll('__LAN_URL__', escapeHtml(data.lanUrl))
    // A replacer function keeps `$` patterns in the SVG from being interpreted.
    .replaceAll('__QR_SVG__', () => data.qrSvg)
    .replaceAll('__QUESTION_COUNT__', String(data.questionCount));
}
