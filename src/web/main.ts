import './style.css';

interface InfoResponse {
  roomCode: string;
  lanUrl: string;
  questionCount: number;
}

function setText(id: string, text: string): void {
  const element = document.getElementById(id);
  if (element) element.textContent = text;
}

async function refreshInfo(): Promise<void> {
  try {
    const response = await fetch('/api/info', { cache: 'no-store' });
    if (!response.ok) return;
    const info = (await response.json()) as InfoResponse;
    setText('room-code', info.roomCode);
    setText('lan-url', info.lanUrl);
    setText('question-count', String(info.questionCount));
  } catch {
    // Keep the server-rendered values when the JSON endpoint is unavailable.
  }
}

void refreshInfo();
