# 追加E2E検証（修正前の記録）— 2026年10月11日

この文書は修正前の検証結果。修正後の状態は `E2E-ASSURANCE-FIX-2026-10-11.md` を参照。

本番URL: https://ekiden-gap.tatsuki-tsuchiyama.workers.dev/

対象main: `a9718f4b18361e64a6bb9afbd8f80f31e103bc1a`。同コミットのデプロイ成功を確認。アプリの製品コードは変更せず、本番ブラウザー操作・実際のSupabase ekidenスキーマ・失敗応答の注入を組み合わせた。

## 結論

正常経路や前回修正した経路が通っても、失敗条件を増やすと未送信記録の消失などが再現する。「ほぼバグなし」と判断できる状態にはまだ達していない。確定不具合は9件（高3・中5・低1）、仕様確認事項は2件。以下は再現結果とコードを照合した記録で、未確認の推測を確定バグに含めない。

表示名「土山竜輝」で管理操作を表示する動作は、ユーザーが明示した仕様として維持した。

## 検証環境と方法

- Desktop Chromium 153.0.8010.12、Firefox 155.0、WebKit 26.6。
- Pixel 7相当のChromium、iPhone 13相当のWebKit。タッチ操作を使用。
- 日本語、Asia/Tokyo。320px幅、横向き、1280px幅、ダークモードも検証。
- テストごとに専用大会・端末・参加者を作成。計測と取り消しの混合操作は固定シードで18操作を行い、各操作後にDBのレコード数・対象チーム・IDの重複を照合。
- 別ブラウザーコンテキストは独立端末として使用。同端末の別タブは同じcookieを使用。
- GET・POST・PATCH・DELETEの失敗、遅延、DBに反映した後の応答消失、再接続を使い分けた。
- 専用大会は最後に削除し、DBから消えていることをassert。専用端末・停止情報も清掃。既存大会・既存ユーザーは変更していない。

最終集計: 異なるシナリオ・環境の組み合わせ181件を実行し、121件成功、60件失敗。失敗の50件は確定不具合9件の再現、10件は仕様確認2件である。これは成功率から信頼度を算出した数値ではない。

- 新規の27シナリオ×5環境=135件: 75成功、60失敗。失敗はすべて5環境で再現。
- 既存45シナリオをFirefoxで本番再検証: 45成功。
- iPhone相当WebKitの実時間10分テスト: 1成功。
- 単体テスト43件成功。TypeScript検査と追加E2EファイルのESLint検査成功。

途中の管理画面3ケースには、通信ライブラリーの再試行を待つ時間不足とNext.jsの空のroute announcerに対する曖昧なセレクターがあった。待機・セレクターを直し、同じ3ケースを5環境で再確認した15回の重複実行は181件に加算せず、最終結果に置き換えた。再確認では「大会なし」誤表示、3件の設定が0件になる削除、追加チームが1件から2件になる重複をそれぞれDB/画面で確認。初回のテスト側の失敗だけをアプリの不具合と数えていない。

テスト終了後、専用大会名・専用端末名でDBを検索して残件0を確認。各fixtureでは所有大会IDごとの清掃assertも通過。

WebKitの停止解除ケースでは、素早い再読み込み中にGETのaccess controlログが出たため、通信完了を待って同ケースを追加再検証した。機能は成功し、再検証のpage-errorsは0件。途中通信のキャンセルに伴う可能性があるログを、再現した製品不具合に加算していない。この1回も181件には重複加算しない。清掃の最終結果は `test-results/assurance-cleanup.json` に保存した。

## 正常に通った主な経路

- 計測、全チームの自動終了、手動終了、取り消し、連打・同時タップ、通過順の固定と次計測での並び替え。
- 独立端末の同時計測と双方のリアルタイム表示。他人の計測に通常ユーザーの編集・削除ボタンを出さない。
- セッション完了PATCHが失敗した場合の保持・再試行。PATCHがDB反映後に応答を失った場合も重複なく終了。
- 計測記録の保存失敗、遅延中の終了・取り消し、DB反映後に応答を失った再送。前回修正したホーム経由の保存待ち・失敗時の遷移停止もFirefoxで再検証。
- 取得エラー時に既存記録を削除しない。計測一覧のキャッシュ保持・エラー表示・取得再試行・再接続後の追いつき。
- 練習計測をDBに保存せず、再読み込みで消す。保存済みの本番計測を期間終了時に完了させる。
- 大会作成・期間編集・日本時間/UTC変換・分単位の期間・モバイル入力の巻き戻り対策。
- 参加、匿名参加、名前変更、結果編集、削除確認のキャンセルと実行。セッションDELETE失敗時も計測記録を保持して再試行。
- 利用停止済み端末は再読み込みすると停止され、停止解除後に再読み込みすれば参加できる。

実時間の10分テストは時計を加速せずに実行。65秒時点で計測中・新しいheartbeatを確認し、最初のタップから600,499ms後に完了状態、同じ計測時刻、1件の保存済み記録を確認した。別途、時計を進める境界テストも実行し、実時間テストとは区別した。

## 発見事項

### A1 高: ブラウザーの戻る・再読み込みで未送信記録が消える

再現: 本番計測でAを保存 → BのPOSTだけ失敗させて「再送」を表示 → ブラウザーBackでホームへ戻り通信を戻す、またはPOST失敗中にページを再読み込み → 表示タブを開く。

結果: AだけがDB・一覧に残り、Bの元IDは存在しない。ホームリンクの保存ガードではブラウザー履歴移動を捕捉できず、再読み込みにも耐える永続キューがない。beforeunloadのkeepalive再送は成功保証がない。

テスト: `unsynced record survives browser Back...`、`unsynced record survives full reload...`。
関連: `src/hooks/useMeasurement.ts` の `leaveMeasuringSession` と `beforeunload`、`src/components/HomeLink.tsx`。

### A2 高: 参加期間終了時に未送信の本番記録が消える

再現: 終了境界を約12秒後に置く → Aを保存 → BのPOSTを失敗させる → 「計測（練習）」に切り替わるまで待つ → 通信を戻して表示する。

結果: Bは保存されず、画面内の再送対象からも消える。モード変更時のbest-effort送信後にローカル状態をクリアするため。保存済みAは残る。

テスト: `unsynced live tap survives participation period ending`。
関連: `src/hooks/useMeasurement.ts` のモード切り替えeffect（`leaveMeasuringSession` → `clearLocalMeasurement`）。

### A3 高: 大会編集で定型設定の取得失敗を空と扱い、保存すると削除する

再現: 管理者で専用大会の編集ページへ入るとき `race_presets` GETを失敗させる → 読み込み完了後に通信を戻す → 何も削除せず「変更を保存」。

結果: 地点A地点・ゴールとコメント向かい風強めの3件が、DBからすべて削除され0件になった。管理画面はpresetsの取得エラーを見ず、空のフォームを作る。保存時はDBから取得した既存IDを空のフォームとの差分として削除する。

テスト: `failed preset load cannot erase existing presets when the form is saved`。
関連: `src/components/race/EditRaceForm.tsx` の初期読込と `syncPresets`。

### A4 中: 大会編集の途中失敗後に再保存すると、新しいチームが重複する

再現: チームを1つ追加 → チームINSERT後の地点PATCHを失敗させる → 「地点の更新に失敗」を確認 → 通信を戻し「変更を保存」を再実行。

結果: 追加したチームがDBに2件できた。INSERT成功後もフォームの新規行IDがnullのままであり、再保存時に同じチームを再INSERTする。

テスト: `retry after a preset save failure does not duplicate a newly added team`。
関連: `src/components/race/EditRaceForm.tsx` のチーム保存処理。

### A5 中: 利用停止しても既に開いている画面は計測・保存を続行できる

再現: 参加者がAを計測して終了 → 別端末の管理者がその人をUIから利用停止 → 停止対象端末を再読み込みせず、新しい計測でBをタップ。

結果: 停止がblocked_devicesに反映されていても、記録が1件から2件に増える。参加時・初期読み込みでは確認するが、既存画面の計測時には確認しない。名前で管理者表示する仕様とは別の問題。

テスト: `admin block prevents further measurement on the participant already open`。
関連: `src/app/races/[raceId]/RacePageClient.tsx`、`src/hooks/useMeasurement.ts`。

### A6 中: 10分自動終了の保存失敗後に、再送が短時間で繰り返される

再現: Aを保存 → BのPOSTを失敗させる → ブラウザー時計を10分進め、タイマーを再開する。

結果: 約1秒の観測で失敗POSTが8回に到達したため、テスト側のゲートで以後を止めた。実サービスへ負荷をかけるための反復ではなく、失敗POSTはブラウザー内で遮断。期限後のdelay=0タイマーを再レンダーで再登録し、失敗でautoCompleteLockを戻すことが原因。実時間の正常終了テストは通っているが、失敗時のこの検証は加速時計を使用した。

テスト: `accelerated expired timeout does not repeatedly retry a failing record`。
関連: `src/components/measurement/MeasurementPanel.tsx` の `runAutoComplete` と10分タイマーeffect。

### A7 中: 大会編集ページの取得エラーを「大会が見つかりません」と表示する

再現: 管理者で大会編集へアクセスし、races GETだけ失敗させ、通信ライブラリーの再試行完了まで待つ。

結果: 実在する専用大会なのに「大会が見つかりません」を表示した。編集ページの `raceError || !raceData` が同じnotFound分岐になっている。通常の大会ページで修正された経路とは異なる。

テスト: `race edit read failure is not reported as nonexistent`。
関連: `src/components/race/EditRaceForm.tsx` の初期読み込み。

### A8 仕様確認: 同端末の別タブを開くと、元タブの計測が完了扱いになる

再現: タブ1でAを保存し計測を続ける → 同じcontext/cookieのタブ2で同大会を開く。

結果: タブ1は計測中のUIのままなのに、DBのそのセッションがcompletedになる。別タブの初期化が同じobserverの古いmeasuringセッションを一律終了させる。記録そのものは消えない。同じ人の同時計測を禁止する設計であっても、元タブへの通知・操作停止が必要かは仕様確認が必要。

テスト: `closing another tab does not complete an actively measuring tab`（assertはタブ2を開いた直後に実施）。
関連: `src/lib/measurement/closeOwnSessions.ts`、`src/hooks/useMeasurement.ts` の再オープンeffect。

### A9 低: ヘルプのモーダルからキーボードフォーカスが抜ける

再現: ヘルプを開く → 自動フォーカスされた閉じるボタンでShift+Tab。

結果: モーダル外にフォーカスが移る。背景をinertにする処理・フォーカストラップがない。キーボード利用時の問題。モバイル相当でもキーボード入力を送った結果であり、実機の読み上げ機能は未検証。

テスト: `help dialog contains keyboard focus until closed`。
関連: `src/components/help/HelpGuideDialog.tsx`。

### A10 中: ホームの大会一覧取得失敗時、同時に「まだ大会がありません」と表示する

再現: ホームのraces GETにエラー応答を返す。

結果: 「大会一覧の取得に失敗しました」と同時に、0件確定を示す「まだ大会がありません。」を表示した。RaceBrowserは取得失敗でraces=[]にし、error表示と空状態を両方描画する。

テスト: `home list failure must not simultaneously claim that no races exist`。
関連: `src/components/race/RaceBrowser.tsx`。

### 仕様確認: 既に開いた参加者画面のチーム名が編集後も古い

大会のチーム名をDB更新し、フォーカス復帰を通知しても準備画面のチームボタンは古い名前を保持した。大会名・参加期間はフォーカス時に取得し直すが、teams/presetsは取得し直さない。編集内容をリアルタイムに参加者へ反映すべきか、再読み込みを前提とするかは仕様次第なので、確定バグ数に含めない。

テスト: `observer sees a team rename after returning focus without reloading`。

## 再実行

ローカルの`.env.local`に既存のSupabase接続情報を置く。以下は本番を対象とするため、専用テストデータが一時的に作成される。現状の不具合に対して期待される正常動作をassertしているため、既知バグのケースは失敗する。

```sh
E2E_BASE_URL=https://ekiden-gap.tatsuki-tsuchiyama.workers.dev npx playwright test -c e2e/assurance.config.ts --workers=2
E2E_BASE_URL=https://ekiden-gap.tatsuki-tsuchiyama.workers.dev npx playwright test -c e2e/assurance-extras.config.ts --workers=2
E2E_BASE_URL=https://ekiden-gap.tatsuki-tsuchiyama.workers.dev npx playwright test -c e2e/assurance-regression.config.ts --project=desktop-firefox
E2E_BASE_URL=https://ekiden-gap.tatsuki-tsuchiyama.workers.dev npx playwright test -c e2e/soak-assurance.config.ts
```

`test-results/assurance*`にJSON、スクリーンショット、失敗traceを保存。これらはgitignore対象。集約結果は `test-results/assurance-summary.json`。管理画面の再確認は `test-results/assurance-admin-confirmed.json`。実時間テストの最初の出力は設定修正前に開始したため `test-results/assurance-setup/soak-assurance.json` に移して保存した。

## 確認範囲の限界と修正後の終了条件

実機iOS/AndroidのOSによる停止・画面ロック・省電力・アプリ切り替え・ブラウザー強制終了、ネイティブ日時picker、VoiceOver/TalkBackは実機で確認が必要。Playwrightのエミュレーションだけで通過とは言えない。10分の正常経路は1回の実時間検証であり、長時間の負荷・多数同時参加・DBサービス全体の障害を網羅したものではない。

確定不具合9件の再現テストを修正後に再実行し、A8とチーム設定の仕様確認を解消し、実機の中断・復帰試験を追加することを「主要な既知不具合なし」と判断する終了条件とする。テスト件数や成功率から「バグゼロの確率」は算出していない。
