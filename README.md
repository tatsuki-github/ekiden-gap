# 駅伝タイム差計測

Next.js / Supabase Realtime / Cloudflare Workersで、複数の観測者の計測結果を共有します。

## 開発

```sh
npm ci
cp .env.local.example .env.local
# NEXT_PUBLIC_SUPABASE_ANON_KEY に INBOX プロジェクトの publishable key を設定
npm run dev
```

## 共有Supabase

接続先はINBOXリポジトリと同じ `inbox-knowledge-prod`（`fjiphdqfbpixumcxgufv`）です。
駅伝アプリの10テーブルは `ekiden` スキーマ、INBOXの非公開データは `knowledge` スキーマに分離しています。

- SupabaseクライアントとRealtimeは `ekiden` を指定します。
- 画面離脱時のREST更新・削除は `Content-Profile: ekiden` を指定します。
- 駅伝アプリは従来どおり匿名で読み書きできます。INBOXのAuthセッションは読み込みません。
- ブラウザーにはpublishable keyだけを渡します。管理者接続・secret keyはサーバーやクライアントの実行環境に追加しません。
- Data APIの公開スキーマは `public`, `graphql_public`, `ekiden`。`knowledge` は公開しません。

[Supabase設定](https://supabase.com/dashboard/project/fjiphdqfbpixumcxgufv/integrations/data_api/settings)

## 移行と復旧

2026-10-08に旧プロジェクト `gqvqchewhwakrsunfcma` から全5テーブルを移行しました。
大会3件、チーム34件、観測者79件、計測セッション15件、計測記録58件のID・日時・全フィールドを保持し、旧／新REST応答の完全一致を確認しています。
旧DBの大会にある `participation_starts_at` / `participation_ends_at` も保持しています。
最新mainの統合時に、端末プロフィール56件、端末と観測者の対応54件、プリセット24件、ブロック済み観測者3件も追加移行しました。ブロック済み端末は0件でした。全10テーブル・326件を保持しています。

旧環境変数と移行直前の全レコードはローカルのgit管理外 `.secret/source-*.env` / `.secret/source-*.json` に保存しています。旧Supabaseは削除していません。
復旧時は旧環境変数に戻し、クライアントのスキーマ・Realtime・RESTプロファイルを `public` に戻して再デプロイします。切り替え後の新しい計測データは別途引き継いでください。

`supabase/migrations/001`〜`010` は旧DBの履歴です。共有プロジェクトに再実行せず、新規作成には `supabase/shared/001_ekiden.sql` と `002_main_features.sql` を順番に使います。
次のコマンドは旧DBからの初回移行用です。既存 `ekiden` スキーマを上書きせず、移行中に旧DBが変化した場合はロールバックします。

```sh
npm run db:share-inbox -- /absolute/path/to/INBOX
```

INBOXのローカル `.secret/knowledge-admin.env`, `.secret/supabase.env` と公開CA証明書を使用します。
SQL適用・データの読み戻し・コピー前後の旧DB比較を1トランザクションで実行し、その後Data API設定で `ekiden` を公開します。

## 確認とデプロイ

```sh
npm test
npx tsc --noEmit
npm run db:verify-inbox
npm run deploy
```

`db:verify-inbox` は共有DBに一時的な検証大会を作り、匿名CRUD、外部キー結合、3テーブルのRealtime、画面離脱時のPOST／PATCH／DELETE、追加テーブルの読み取り、INBOXスキーマの非公開状態を確認して検証データを削除します。
Realtimeチャンネルの接続完了とPostgreSQL購読の準備完了を両方待ってから検証します。

既存コードにはESLintのReact hooks違反が残っています。今回変更したファイルの違反件数は移行前と同じで、新しいDBスクリプトと接続クライアントはlintを通過しています。

`NEXT_PUBLIC_*` はNext.jsビルド時に固定されるため、接続先変更後は必ず再ビルド・再デプロイしてください。
本番: https://ekiden-gap.tatsuki-tsuchiyama.workers.dev

mainへのpushで `.github/workflows/deploy.yml` がOpenNextとWranglerを使って自動デプロイします。GitHub Actionsには `CLOUDFLARE_API_TOKEN` と、INBOXプロジェクトのpublishable keyを入れた `NEXT_PUBLIC_SUPABASE_ANON_KEY` のRepository secretsが必要です。

1つのSupabaseプロジェクトを共有するため、このアプリのために追加プロジェクトを作る必要はありません。容量・転送量・Realtimeなどの利用枠はINBOXと共有します。
