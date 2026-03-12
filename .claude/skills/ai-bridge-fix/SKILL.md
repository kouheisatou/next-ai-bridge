---
name: ai-bridge-fix
description: "next-ai-bridgeを使ったUI自動改善ループ。ブラウザのスクリーンショットを取得してUIの問題を検出し、ソースコードを修正し、結果を再確認するサイクルを自動で回す。UIのレイアウト崩れ、スタイル修正、見た目の改善を行いたいときに使う。"
argument-hint: "[修正したい内容の説明]"
allowed-tools: Bash(curl *), Read, Edit, Write, Glob, Grep
---

# next-ai-bridge UI自動改善ループ

ブラウザのスクリーンショットを使ってUIの問題を自動検出・修正するループを回す。

## 前提条件の確認

```bash
curl -s http://localhost:3100/__bridge/health
```

`bridge` と `browser` が両方 `connected` であること。そうでなければ:
1. `/ai-bridge-serve` でブリッジサーバーを起動
2. `npm run dev` でNext.jsを起動
3. ブラウザでページを開く

## 改善ループの手順

以下のサイクルを問題が解決するまで繰り返す。最大5回のイテレーションで打ち切る。

### ステップ1: 現在の状態をキャプチャ

```bash
curl -s -X POST http://localhost:3000/api/ai-bridge/screenshot | jq -r '.screenshot' | base64 -d > /tmp/screenshot.png
```

Readツールで `/tmp/screenshot.png` を確認し、現在のUIの状態を視覚的に把握する。

### ステップ2: 問題の特定

スクリーンショットを分析し、以下の観点で問題を洗い出す:

- **レイアウト崩れ**: 要素の重なり、はみ出し、不自然な余白
- **レスポンシブ対応**: 画面サイズに対する不適切な配置
- **テキストの問題**: 文字切れ、フォントサイズ、行間
- **色・コントラスト**: 読みにくいテキスト、不適切な色使い
- **アラインメント**: 揃っていない要素
- **ユーザーから指定された問題**: `$ARGUMENTS` の内容

### ステップ3: 関連ソースコードを特定

問題に関連するコンポーネントファイルを探す:

- `app/**/page.tsx` や `components/**/*.tsx` から対象ファイルを特定
- 利用可能なアクション一覧から、問題の要素がどのファイルに定義されているか確認:

```bash
curl -s http://localhost:3000/api/ai-bridge/actions | jq '.actions[] | {id, description, pageRoute}'
```

### ステップ4: ソースコードを修正

Editツールを使ってCSS/JSX/TSXを修正する。修正は最小限にとどめる。

### ステップ5: 結果を確認

修正後、ブラウザのHot Reloadを待ってから再度スクリーンショットを取得する:

```bash
sleep 2 && curl -s -X POST http://localhost:3000/api/ai-bridge/screenshot | jq -r '.screenshot' | base64 -d > /tmp/screenshot_after.png
```

Readツールで `/tmp/screenshot_after.png` を確認し、問題が解決したか判断する。

### ステップ6: ループ判定

- 問題が解決した → ユーザーに修正内容を報告して終了
- まだ問題がある → ステップ2に戻る
- 5回繰り返しても解決しない → ユーザーに状況を報告し、手動対応を提案する

## 複数ページの改善

ページ遷移しながら複数ページを確認する場合:

```bash
curl -s -X POST http://localhost:3000/api/ai-bridge/navigate \
  -H 'Content-Type: application/json' \
  -d '{"url": "/target-page"}' | jq -r '.screenshot' | base64 -d > /tmp/screenshot.png
```

## ユーザーアクション後のUI確認

ボタンクリックやフォーム入力後のUIも確認する場合:

```bash
# 例: ボタンクリック後のUIを確認
curl -s -X POST http://localhost:3000/api/ai-bridge/actions/button_submit | jq -r '.screenshot' | base64 -d > /tmp/screenshot_after_click.png
```

## 報告フォーマット

各イテレーションの結果を以下の形式で報告する:

- **イテレーション N**:
  - 検出した問題: ...
  - 修正内容: ... (ファイル名と変更概要)
  - 結果: 解決 / 未解決 / 部分的に改善
