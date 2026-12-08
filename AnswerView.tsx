import React from 'react';
import { StepIcon } from './StepVisual';

// 【目的】【今の状態】【次の操作】【確認 / 補足】の形の答えを、絵つきで見やすく表示する。
// この形でない文章（エラー文など）は、そのまま表示する。

interface Section {
  kind: 'goal' | 'state' | 'steps' | 'note' | 'other';
  title: string;
  body: string;
}

const KIND_INFO: Record<Section['kind'], { icon: string; label: string; color: string; bg: string }> = {
  goal: { icon: '🎯', label: 'やりたいこと', color: 'var(--main)', bg: 'var(--card)' },
  state: { icon: '📍', label: 'いまの ようす', color: 'var(--sub)', bg: 'var(--card)' },
  steps: { icon: '👉', label: 'つぎに やること', color: 'var(--main)', bg: 'var(--me)' },
  note: { icon: '💡', label: 'ポイント', color: 'var(--sub)', bg: 'var(--card)' },
  other: { icon: '', label: '', color: 'var(--ink)', bg: 'var(--card)' },
};

function kindOf(title: string): Section['kind'] {
  if (title.includes('目的')) return 'goal';
  if (title.includes('状態')) return 'state';
  if (title.includes('操作')) return 'steps';
  if (title.includes('確認') || title.includes('補足')) return 'note';
  return 'other';
}

export function parseAnswer(text: string): Section[] | null {
  const parts = text.split(/【([^】]+)】/);
  if (parts.length < 3) return null;
  const sections: Section[] = [];
  for (let i = 1; i < parts.length; i += 2) {
    const title = parts[i].trim();
    const body = (parts[i + 1] || '').trim();
    if (body) sections.push({ kind: kindOf(title), title, body });
  }
  return sections.some((s) => s.kind === 'steps') ? sections : null;
}

function splitSteps(body: string): string[] {
  return body
    .split('\n')
    .map((l) => l.replace(/^\s*(?:[・･•\-*]|\d+[.．)）]|[①-⑩])\s*/, '').trim())
    .filter(Boolean);
}

// 「設定」のように「」で囲まれた言葉は、ボタンの名前なので目立たせる
function Highlight({ text }: { text: string }) {
  return (
    <>
      {text.split(/(「[^」]+」)/).map((part, i) =>
        part.startsWith('「') && part.endsWith('」') ? (
          <b key={i} className="ys-key">
            {part}
          </b>
        ) : (
          <React.Fragment key={i}>{part}</React.Fragment>
        )
      )}
    </>
  );
}

// 読みあげ用の文章（記号や絵文字を除き、1つずつ区切って読む）
export function toSpeech(text: string): string {
  const sections = parseAnswer(text);
  if (!sections) return text.replace(/[【】「」・]/g, ' ').replace(/\s+/g, ' ').trim();
  const nums = ['ひとつめ', 'ふたつめ', 'みっつめ', 'よっつめ', 'いつつめ', 'むっつめ'];
  return sections
    .map((s) => {
      const info = KIND_INFO[s.kind];
      if (s.kind === 'steps') {
        const steps = splitSteps(s.body).map((st, i) => `${nums[i] ?? i + 1 + '番目'}、${st.replace(/[「」]/g, '').replace(/。+$/, '')}`);
        return `${info.label}。${steps.join('。')}`;
      }
      return `${info.label || s.title}。${s.body.replace(/[「」・]/g, '').replace(/\n+/g, '。').replace(/。+$/, '')}`;
    })
    .join('。 ');
}

export function AnswerView({ text }: { text: string }) {
  const sections = parseAnswer(text);
  if (!sections) {
    return <div className="whitespace-pre-wrap break-words">{text}</div>;
  }
  return (
    <div className="flex flex-col gap-3">
      {sections.map((s, idx) => {
        const info = KIND_INFO[s.kind];
        if (s.kind === 'steps') {
          const steps = splitSteps(s.body);
          return (
            <section key={idx} className="rounded-2xl p-3" style={{ background: info.bg, border: '2px solid var(--line)' }}>
              <h3 className="font-bold m-0 mb-2" style={{ color: info.color }}>
                <span aria-hidden="true">{info.icon} </span>
                {info.label}
              </h3>
              <ol className="list-none m-0 p-0 flex flex-col gap-3">
                {steps.map((st, i) => (
                  <li key={i} className="flex items-start gap-3">
                    <span
                      aria-hidden="true"
                      className="flex items-center justify-center font-bold rounded-full shrink-0"
                      style={{ width: '1.8em', height: '1.8em', background: 'var(--main)', color: 'var(--on-main)' }}
                    >
                      {i + 1}
                    </span>
                    <span className="flex-1 break-words">
                      <Highlight text={st} />
                    </span>
                    <StepIcon text={st} size={44} />
                  </li>
                ))}
              </ol>
            </section>
          );
        }
        return (
          <section key={idx} className="px-1">
            <h3 className="font-bold m-0" style={{ color: info.color, fontSize: '0.85em' }}>
              <span aria-hidden="true">{info.icon} </span>
              {info.label || s.title}
            </h3>
            <p className="m-0 whitespace-pre-wrap break-words">
              <Highlight text={s.body} />
            </p>
          </section>
        );
      })}
    </div>
  );
}
