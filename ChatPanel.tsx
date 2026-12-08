import React, { useEffect, useRef, useState } from 'react';
import { Message } from '../types';
import { TemplateGrid } from './TemplateGrid';
import { AnswerView, toSpeech } from './AnswerView';
import { speak, stopSpeaking, speechSupported } from '../lib/speech';

interface Props {
  messages: Message[];
  showTemplates: boolean;
  busy: boolean;
  autoRead: boolean;
  onSend: (text: string, image?: string) => void;
  onChoose: (msgId: string, value: string) => void;
  onReset: () => void;
}

const SR: any = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

const PRIMARY_STYLE = { background: 'var(--main)', color: 'var(--on-main)', borderColor: 'var(--main)' } as const;

export function ChatPanel({ messages, showTemplates, busy, autoRead, onSend, onChoose, onReset }: Props) {
  const [input, setInput] = useState('');
  const [pendingImage, setPendingImage] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const lastSpokenId = useRef<string | null>(null);

  const readAloud = (text: string) => {
    setSpeaking(true);
    speak(toSpeech(text), () => setSpeaking(false));
  };

  // 新しい答えが出たら、自動で読みあげる（ヘッダーで「入」のとき）
  useEffect(() => {
    const last = messages[messages.length - 1];
    if (!last || last.sender !== 'assistant' || !last.text) return;
    if (lastSpokenId.current === last.id) return;
    lastSpokenId.current = last.id;
    if (autoRead && speechSupported()) readAloud(last.text);
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages]);

  // 画面を切りかえたときは、読みあげを止める
  useEffect(() => () => stopSpeaking(), []);

  const handleFile = (f: File | undefined) => {
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => setPendingImage(reader.result as string);
    reader.readAsDataURL(f);
  };

  const startMic = () => {
    if (!SR) return;
    try {
      const r = new SR();
      r.lang = 'ja-JP';
      r.onresult = (e: any) => setInput(e.results[0][0].transcript);
      r.onerror = () => setListening(false);
      r.onend = () => setListening(false);
      r.start();
      setListening(true);
    } catch {
      setListening(false);
    }
  };

  const send = () => {
    const text = input.trim();
    if (!text && !pendingImage) return;
    stopSpeaking();
    onSend(text, pendingImage || undefined);
    setInput('');
    setPendingImage(null);
  };

  return (
    <section>
      {showTemplates && <TemplateGrid onPick={(t) => onSend(t)} />}

      <div aria-live="polite">
        {messages.map((m) => (
          <div
            key={m.id}
            className={`ys-card my-3 ${m.sender === 'user' ? 'ml-6' : 'mr-1'}`}
            style={m.sender === 'user' ? { background: 'var(--me)' } : undefined}
          >
            {m.sender === 'user' ? (
              <div className="whitespace-pre-wrap break-words">
                <span aria-hidden="true">🗣️ </span>
                {m.text || '（画面の写真を送りました）'}
              </div>
            ) : (
              <AnswerView text={m.text} />
            )}
            {m.image && <img src={m.image} alt="送った画面の写真" className="max-w-[160px] rounded-lg mt-1.5" />}

            {m.choices && (
              <div className="flex gap-2 flex-wrap mt-3">
                {m.choices.map((ch) => (
                  <button key={ch.value} className="ys-btn font-bold" disabled={busy} onClick={() => onChoose(m.id, ch.value)}>
                    {ch.value === 'iphone' ? '🍎 ' : ch.value === 'android' ? '🤖 ' : '❓ '}
                    {ch.label}
                  </button>
                ))}
              </div>
            )}

            {m.sender === 'assistant' && m.text && !m.choices && (
              <>
                <div className="flex gap-2 flex-wrap mt-3">
                  {speechSupported() && (
                    <button className="ys-btn font-bold" onClick={() => readAloud(m.text)}>
                      🔊 読みあげる
                    </button>
                  )}
                  {speaking && (
                    <button
                      className="ys-btn font-bold"
                      onClick={() => {
                        stopSpeaking();
                        setSpeaking(false);
                      }}
                    >
                      ⏹ とめる
                    </button>
                  )}
                </div>
                {m.source === 'faq' && (
                  <p className="text-sm mt-2 mb-0" style={{ color: 'var(--sub)' }}>
                    💡 よくある相談への答えです。うまくいかないときは、下に書いて送ってください。
                  </p>
                )}
              </>
            )}
          </div>
        ))}

        {busy && (
          <div className="ys-card my-3 mr-1" role="status">
            <span aria-hidden="true">🤔 </span>
            かんがえています…。すこし、おまちください。
          </div>
        )}
        <div ref={endRef} />
      </div>

      <h2 className="text-lg mt-5 mb-2">✏️ 自分の言葉で聞く</h2>
      <textarea
        className="w-full rounded-2xl p-3 min-h-[110px]"
        style={{ background: 'var(--card)', border: '2px solid var(--line)', color: 'var(--ink)' }}
        placeholder="例：LINEの写真がひらけません"
        value={input}
        onChange={(e) => setInput(e.target.value)}
      />
      {pendingImage && (
        <div className="mt-2">
          <img src={pendingImage} alt="選んだ写真" className="max-w-[140px] rounded-lg block" />
          <button className="ys-btn mt-1" onClick={() => setPendingImage(null)}>
            ❌ 写真をやめる
          </button>
        </div>
      )}
      <div className="flex gap-2 flex-wrap mt-2">
        <button className="ys-btn font-bold" style={PRIMARY_STYLE} disabled={busy} onClick={send}>
          ✉️ 送る
        </button>
        {SR && (
          <button className="ys-btn font-bold" onClick={startMic}>
            {listening ? '🎤 聞いています…' : '🎤 こえで話す'}
          </button>
        )}
        <button className="ys-btn font-bold" onClick={() => fileRef.current?.click()}>
          📷 画面の写真を見せる
        </button>
        <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => handleFile(e.target.files?.[0])} />
        {!showTemplates && (
          <button className="ys-btn font-bold" onClick={onReset}>
            🔙 はじめから
          </button>
        )}
      </div>
      <p className="text-sm mt-2" style={{ color: 'var(--sub)' }}>
        ⚠️ AIの案内は、間違うことがあります。お金や暗証番号の話が出たら、家族か、消費者ホットライン「188」に相談してください。
      </p>
    </section>
  );
}
