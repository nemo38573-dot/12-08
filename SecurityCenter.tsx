import React, { useEffect, useRef, useState } from 'react';
import { speak, stopSpeaking, speechSupported } from '../lib/speech';

type Level = 'danger' | 'caution' | 'ok' | 'unknown';

const LEVEL_INFO: Record<Level, { icon: string; label: string; color: string; bg: string }> = {
  danger: { icon: '🚨', label: 'あぶない！', color: 'var(--warn)', bg: 'var(--warn-bg)' },
  caution: { icon: '⚠️', label: 'ちゅうい', color: 'var(--caution)', bg: 'var(--caution-bg)' },
  ok: { icon: '✅', label: 'たぶん 大丈夫', color: 'var(--ok)', bg: 'var(--ok-bg)' },
  unknown: { icon: '🔎', label: '調べた けっか', color: 'var(--ink)', bg: 'var(--card)' },
};

function levelOf(firstLine: string): Level {
  if (firstLine.includes('あぶない') || firstLine.includes('危ない') || firstLine.includes('危険')) return 'danger';
  if (firstLine.includes('ちゅうい') || firstLine.includes('注意')) return 'caution';
  if (firstLine.includes('大丈夫')) return 'ok';
  return 'unknown';
}

export function SecurityCenter({ autoRead }: { autoRead: boolean }) {
  const [text, setText] = useState('');
  const [image, setImage] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => () => stopSpeaking(), []);

  const handleFile = (f: File | undefined) => {
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => setImage(reader.result as string);
    reader.readAsDataURL(f);
  };

  const check = async () => {
    const t = text.trim();
    if (!t && !image) return;
    stopSpeaking();
    setLoading(true);
    setResult(null);
    try {
      const res = await fetch('/api/check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: t, image: image || undefined }),
      });
      const data = await res.json();
      const out = data.error ? data.message || 'うまく調べられませんでした。' : data.text || '';
      setResult(out);
      if (!data.error && autoRead && speechSupported()) speak(out.replace(/\s+/g, ' '));
    } catch {
      setResult('うまく調べられませんでした。もう一度お試しください。');
    }
    setLoading(false);
  };

  const lines = (result || '').split('\n');
  const level = result ? levelOf(lines[0]) : 'unknown';
  const info = LEVEL_INFO[level];
  const body = level === 'unknown' ? result || '' : lines.slice(1).join('\n').trim();

  return (
    <section>
      <div className="ys-card ys-warn">
        <b style={{ color: 'var(--warn)' }}>🛡️ まず 覚えておくこと</b>
        <ul className="list-none m-0 p-0 mt-2 flex flex-col gap-1.5">
          <li>⏰ 「今すぐ」「お金を払って」と 急がせる連絡は、あやしい</li>
          <li>🔑 暗証番号や パスワードは、だれにも 教えない</li>
          <li>🔗 知らない リンクは、押さない</li>
          <li>📞 迷ったら、家族か、消費者ホットライン「188」に 電話</li>
        </ul>
      </div>

      <h2 className="text-lg mt-5 mb-2">🔎 届いた メッセージを 調べる</h2>
      <p className="text-sm" style={{ color: 'var(--sub)' }}>
        メールや SMS の文章を 貼りつけるか、画面の写真を 見せてください。英語のメッセージも、日本語で 説明します。
      </p>
      <textarea
        className="w-full rounded-2xl p-3 min-h-[110px]"
        style={{ background: 'var(--card)', border: '2px solid var(--line)', color: 'var(--ink)' }}
        placeholder="ここに文章を貼りつけ"
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      {image && (
        <div className="mt-2">
          <img src={image} alt="調べる画面の写真" className="max-w-[140px] rounded-lg block" />
          <button className="ys-btn mt-1" onClick={() => setImage(null)}>
            ❌ 写真をやめる
          </button>
        </div>
      )}
      <div className="flex gap-2 flex-wrap mt-2">
        <button
          className="ys-btn font-bold"
          style={{ background: 'var(--main)', color: 'var(--on-main)', borderColor: 'var(--main)' }}
          disabled={loading}
          onClick={check}
        >
          🔎 あやしいか 調べる
        </button>
        <button className="ys-btn font-bold" onClick={() => fileRef.current?.click()}>
          📷 画面の写真を 見せる
        </button>
        <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => handleFile(e.target.files?.[0])} />
      </div>

      {loading && (
        <div className="ys-card mt-3" role="status">
          🤔 しらべています…。すこし、おまちください。
        </div>
      )}

      {result && !loading && (
        <div className="mt-3 rounded-2xl p-3" style={{ background: info.bg, border: `3px solid ${info.color}` }}>
          <div className="font-bold" style={{ color: info.color, fontSize: '1.3em' }}>
            <span aria-hidden="true">{info.icon} </span>
            {info.label}
          </div>
          {body && <div className="whitespace-pre-wrap break-words mt-2">{body}</div>}
          {speechSupported() && (
            <div className="mt-3">
              <button className="ys-btn font-bold" onClick={() => speak(result.replace(/\s+/g, ' '))}>
                🔊 読みあげる
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
