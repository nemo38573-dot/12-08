// 読みあげ（ブラウザの音声合成）。パソコン・スマホの中だけで動き、お金はかかりません。
let currentOnEnd: (() => void) | null = null;

export function speechSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

export function stopSpeaking() {
  if (!speechSupported()) return;
  window.speechSynthesis.cancel();
  currentOnEnd?.();
  currentOnEnd = null;
}

export function speak(text: string, onEnd?: () => void) {
  if (!speechSupported() || !text.trim()) return;
  window.speechSynthesis.cancel();
  currentOnEnd?.();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'ja-JP';
  u.rate = 0.8; // ゆっくりめ
  const done = () => {
    if (currentOnEnd === done) currentOnEnd = null;
    onEnd?.();
  };
  currentOnEnd = done;
  u.onend = done;
  u.onerror = done;
  window.speechSynthesis.speak(u);
}
