# 駅伝タイム差計測（ekiden-gap）

複数観測者の計測結果をリアルタイムに共有する、駅伝タイム差計測 Web アプリです。  
**Next.js / Supabase Realtime / Cloudflare Workers（OpenNext）** で構成し、オフライン耐性・べき等リトライ・E2E 検証までを一貫して設計しています。

## アーキテクチャ概要

```mermaid
flowchart LR
  User["観測者ブラウザ<br/>(複数端末同時接続)"] -->|"HTTPS / Realtime"| CF["Cloudflare Workers<br/>(Next.js + OpenNext)"]
  User -->|"publishable key のみ<br/>ekiden スキーマ"| SB["Supabase<br/>PostgreSQL + Realtime"]
  User -. "画面離脱時 KEEP-ALIVE REST<br/>(Content-Profile: ekiden)" .-> SB
```

## 技術的な工夫

- **スキーマ分離 & 最小権限**: アプリ専用スキーマ（`ekiden`）を分離し、ブラウザには publishable key のみを配布（secret key・管理者接続は実行環境に含めない）。
- **異常系・オフライン耐性**: ブラウザストレージが利用不可の場合の未送信レコード保持、作成リトライのべき等化、結果不明な Undo の整合確認を実装。
- **品質担保**: Vitest による単体テストと Playwright E2E テストに加え、GitHub Actions による自動デプロイを整備。

## ローカル開発

```sh
npm ci
cp .env.local.example .env.local
# .env.local にご自身の Supabase URL / publishable key を設定
npm run dev
```

`NEXT_PUBLIC_*` は Next.js ビルド時に固定されるため、接続先変更後は再ビルド・再デプロイが必要です。

## テスト・デプロイ

```sh
npm test
npx tsc --noEmit
npm run test:e2e
npm run deploy
```

- `supabase/shared/001_ekiden.sql` / `002_main_features.sql` を順番に適用して専用スキーマを初期化します（`supabase/migrations/001`〜`010` は旧構成の履歴）。
- `main` への push で `.github/workflows/deploy.yml` が OpenNext と Wrangler を用いて Cloudflare Workers へ自動デプロイします（必要な Repository secrets: `CLOUDFLARE_API_TOKEN`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`）。
