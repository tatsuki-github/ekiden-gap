"use client";

import { useEffect, useId, useRef } from "react";

type HelpStep = {
  title: string;
  body: string;
  imageSrc: string;
  imageAlt: string;
};

const STEPS: HelpStep[] = [
  {
    title: "1. 大会を選ぶ",
    body: "ホーム画面の一覧から大会を選び、「参加する」を押します。カテゴリーは男子（青）／女子（ピンク）で色分けされています。参加期間がある大会は期間も表示され、期間外は「期間外・練習可」と出ます。",
    imageSrc: "/help/01-races.png",
    imageAlt: "大会一覧の画面",
  },
  {
    title: "2. 新しい大会を作る（管理者）",
    body: "大会の新規作成は管理者だけができます。右上の「新規作成」から、大会名・カテゴリー・参加期間（時間単位）・参加チームを入れて「大会を作成」を押します。参加期間を空にすると、いつでも計測・保存できます。",
    imageSrc: "/help/07-create-race.png",
    imageAlt: "大会作成画面",
  },
  {
    title: "3. 名前を入れて参加",
    body: "計測者名を入力して「参加する」を押します。決めなくてよいときは「匿名で参加」でも大丈夫です。一度入れた名前は、この端末の他の大会でも自動で使われます。",
    imageSrc: "/help/02-join.png",
    imageAlt: "参加情報の入力画面",
  },
  {
    title: "4. 計測と表示のタブ",
    body: "大会画面は「計測」と「表示」の2つのタブです。計測でタップし、表示でみんなの結果を見ます。画面右上の「？」から、いつでもこの使い方を開けます。",
    imageSrc: "/help/03-location.png",
    imageAlt: "計測タブの画面",
  },
  {
    title: "5. 参加期間と練習計測",
    body: "参加期間外でも計測はできますが「練習計測モード」です。結果は表示タブにも出ますが保存されず、ページを再読み込みすると消えます。本番の保存付き計測は、参加期間内だけです。タブが「計測（練習）」になっているときが練習です。",
    imageSrc: "/help/11-practice.png",
    imageAlt: "練習計測モードの案内が出ている画面",
  },
  {
    title: "6. 地点を選ぶ",
    body: "「計測」タブで、いま見ている場所（A地点・ゴールなど）を先に選びます。地点を選ばないとチームをタップできません。「＋」から新しい地点も追加できます。",
    imageSrc: "/help/03-location.png",
    imageAlt: "地点選択画面",
  },
  {
    title: "7. 通過したらチームをタップ",
    body: "選手が目の前を通過したら、そのチームのボタンをすぐタップします。最初にタップしたチームが基準（0秒）になり、以降は秒差が表示されます。",
    imageSrc: "/help/04-ready.png",
    imageAlt: "チームタップ前の計測画面",
  },
  {
    title: "8. 続けて計測して終了",
    body: "次に通過したチームも同じようにタップします。間違えたら「取り消し」で直前のタップを戻せます。全チームをタップするか、計測開始から10分経つと自動で終了します。手動で終わらせるときは「計測終了」を押し、表示タブで結果を確認します。",
    imageSrc: "/help/05-measuring.png",
    imageAlt: "計測中の画面",
  },
  {
    title: "9. 表示タブでみんなの結果を見る",
    body: "「表示」タブでは、各地点のタイム差が一覧で見られます。自分や他の人の計測もリアルタイムで更新されます。練習の結果には「練習・再読み込みで消えます」と表示されます。",
    imageSrc: "/help/06-display.png",
    imageAlt: "表示タブの計測一覧",
  },
  {
    title: "10. 計測を編集する",
    body: "表示タブで、自分の計測の「編集」を押すと、名前・地点・コメントを直せます。定型コメント（向かい風強めなど）をタップして入れることもできます。終わったら「変更を保存」を押します。",
    imageSrc: "/help/08-edit-session.png",
    imageAlt: "計測の編集画面",
  },
  {
    title: "11. 計測を削除する／名前を変える",
    body: "自分の計測は「削除」で消せます（確認が出ます）。画面下の「計測者」横の「編集」や「名前を設定」から、この端末の名前をいつでも変えられます。名前はどの大会でも共通です。",
    imageSrc: "/help/09-rename.png",
    imageAlt: "計測の削除と名前変更",
  },
  {
    title: "12. 大会を編集する（管理者）",
    body: "大会設定の編集・削除も管理者だけです。ホームの各大会にある「編集」から、大会名、カテゴリー、参加期間、チーム（並び順・色）、計測地点、定型コメントを直し、「変更を保存」で反映されます。",
    imageSrc: "/help/10-edit-race.png",
    imageAlt: "大会の編集画面",
  },
];

type HelpGuideDialogProps = {
  open: boolean;
  onClose: () => void;
};

export function HelpGuideDialog({ open, onClose }: HelpGuideDialogProps) {
  const titleId = useId();
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))]"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="flex max-h-[min(88dvh,calc(100dvh-2rem))] w-full max-w-md flex-col overflow-hidden rounded-2xl bg-white shadow-xl dark:bg-zinc-900"
      >
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-zinc-200 px-4 py-3 dark:border-zinc-700">
          <div className="min-w-0 pt-0.5">
            <h2 id={titleId} className="text-lg font-bold leading-tight">
              使い方
            </h2>
            <p className="mt-1 text-xs leading-snug text-zinc-500">
              駅伝の通過タイム差を、みんなで共有するアプリです
            </p>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-zinc-300 text-lg leading-none text-zinc-700 dark:border-zinc-600 dark:text-zinc-200"
            aria-label="閉じる"
          >
            ×
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-6 overflow-y-auto overscroll-contain px-4 py-4">
          <p className="text-sm leading-relaxed text-zinc-600 dark:text-zinc-300">
            コース脇で選手が通過した瞬間にチーム名をタップするだけで、先頭との秒差が記録されます。下の手順を上から順に見てください。
          </p>

          {STEPS.map((step) => (
            <section key={step.title} className="space-y-2">
              <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-50">
                {step.title}
              </h3>
              <p className="text-sm leading-relaxed text-zinc-600 dark:text-zinc-300">
                {step.body}
              </p>
              <img
                src={step.imageSrc}
                alt={step.imageAlt}
                className="w-full rounded-xl border border-zinc-200 dark:border-zinc-700"
                loading="lazy"
              />
            </section>
          ))}

          <section className="space-y-2 rounded-xl bg-zinc-50 p-3 text-sm text-zinc-600 dark:bg-zinc-800/60 dark:text-zinc-300">
            <p className="font-semibold text-zinc-800 dark:text-zinc-100">
              そのほかの機能
            </p>
            <ul className="list-disc space-y-1.5 pl-5">
              <li>
                地点の「＋」や大会編集から、計測地点・定型コメントを追加できます
              </li>
              <li>
                チームにはユニフォームのメイン色・アクセント色を設定できます（大会編集・管理者）
              </li>
              <li>
                管理者は表示タブから迷惑行為のある端末を利用停止できます
              </li>
              <li>
                通信に失敗した計測は「再送」でやり直せます
              </li>
            </ul>
          </section>
        </div>

        <div className="shrink-0 border-t border-zinc-200 p-3 dark:border-zinc-700">
          <button
            type="button"
            onClick={onClose}
            className="w-full rounded-lg bg-zinc-900 py-3 text-sm font-semibold text-white dark:bg-zinc-100 dark:text-zinc-900"
          >
            閉じる
          </button>
        </div>
      </div>
    </div>
  );
}

type HelpButtonProps = {
  onClick: () => void;
  className?: string;
};

export function HelpButton({ onClick, className = "" }: HelpButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="使い方を見る"
      title="使い方"
      className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-zinc-300 text-base font-semibold text-zinc-600 hover:bg-zinc-50 dark:border-zinc-600 dark:text-zinc-300 dark:hover:bg-zinc-800 ${className}`}
    >
      ?
    </button>
  );
}
