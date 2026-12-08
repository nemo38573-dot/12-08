import React from 'react';

interface Item {
  emoji: string;
  label: string;
}
interface Group {
  title: string;
  items: Item[];
}

// 体験会で「よく使う」と分かった、LINE・写真・調べものを先頭に置いている
const GROUPS: Group[] = [
  {
    title: '💬 LINE・写真・調べもの',
    items: [
      { emoji: '💬', label: 'LINEで写真を送りたい' },
      { emoji: '👥', label: 'LINEの友だちを追加したい' },
      { emoji: '📸', label: '画面を写真にとりたい' },
      { emoji: '🔎', label: '調べものをしたい' },
    ],
  },
  {
    title: '🔧 スマホの操作',
    items: [
      { emoji: '🔠', label: '文字を大きくしたい' },
      { emoji: '🔈', label: '音が出ない' },
      { emoji: '🔄', label: '再起動のしかた' },
      { emoji: '⬆️', label: 'アプリを新しくしたい' },
      { emoji: '🔔', label: '通知を減らしたい' },
      { emoji: '🗑️', label: 'アプリを消したい' },
    ],
  },
  {
    title: '🔋 電池・つながり・容量',
    items: [
      { emoji: '🔋', label: '電池がすぐなくなる' },
      { emoji: '📶', label: 'Wi-Fiにつながらない' },
      { emoji: '💾', label: '容量がいっぱいと出る' },
    ],
  },
  {
    title: '🛡️ あんしん',
    items: [
      { emoji: '🚨', label: 'あやしいメールが来た' },
      { emoji: '🔤', label: '英語の表示が出た' },
    ],
  },
];

export function TemplateGrid({ onPick }: { onPick: (text: string) => void }) {
  return (
    <div>
      <p className="font-bold">こまっていることの 絵を、ひとつ 押してください。</p>
      {GROUPS.map((g) => (
        <section key={g.title} className="mb-4">
          <h2 className="text-base font-bold m-0 mb-2" style={{ color: 'var(--sub)' }}>
            {g.title}
          </h2>
          <div className="grid grid-cols-2 gap-2.5">
            {g.items.map((it) => (
              <button
                key={it.label}
                className="ys-btn flex flex-col items-center justify-center gap-1 font-bold text-center"
                style={{ minHeight: 104 }}
                onClick={() => onPick(it.label + '。')}
              >
                <span aria-hidden="true" style={{ fontSize: '1.8em', lineHeight: 1 }}>
                  {it.emoji}
                </span>
                <span style={{ fontSize: '0.9em' }}>{it.label}</span>
              </button>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
