---
name: ai-bridge-browse
description: "next-ai-bridgeを使ってブラウザを操作する。スクリーンショット取得、ボタンクリック、テキスト入力、ページ遷移など、あらゆるUI操作をAPIで実行できる。UIの見た目を確認したいとき、ユーザーアクションをシミュレートしたいとき、UIの動作テストをしたいときに使う。"
argument-hint: "[screenshot|click|type|navigate|actions] [options...]"
allowed-tools: Bash(curl *), Read
---

# next-ai-bridge ブラウザ操作

APIを通じてブラウザ上のUIを操作し、結果をスクリーンショットで確認する。

## 前提条件の確認

操作前に以下を確認する:

```bash
curl -s http://localhost:3100/__bridge/health
```

`bridge` と `browser` が両方 `connected` であること。そうでなければ `/ai-bridge-serve` を先に実行する。

## 基本操作

### 現在の画面をスクリーンショットで確認

```bash
curl -s -X POST http://localhost:3000/api/ai-bridge/screenshot | jq -r '.screenshot' | base64 -d > /tmp/screenshot.png
```

スクリーンショットを取得したら、必ず `/tmp/screenshot.png` をReadツールで画像として確認する。

### 利用可能なアクション一覧

```bash
curl -s http://localhost:3000/api/ai-bridge/actions | jq .
```

### OpenAPI仕様を取得

```bash
curl -s http://localhost:3000/api/ai-bridge/spec
```

## アクション実行

### クリック

```bash
curl -s -X POST http://localhost:3000/api/ai-bridge/actions/{actionId} \
  -H 'Content-Type: application/json' | jq -r '.screenshot' | base64 -d > /tmp/screenshot.png
```

### テキスト入力

```bash
curl -s -X POST http://localhost:3000/api/ai-bridge/actions/{actionId} \
  -H 'Content-Type: application/json' \
  -d '{"text": "入力テキスト", "clear": true}' | jq -r '.screenshot' | base64 -d > /tmp/screenshot.png
```

### ページ遷移

```bash
curl -s -X POST http://localhost:3000/api/ai-bridge/navigate \
  -H 'Content-Type: application/json' \
  -d '{"url": "/target-page"}' | jq -r '.screenshot' | base64 -d > /tmp/screenshot.png
```

### 特定要素のスクリーンショット

```bash
curl -s -X POST http://localhost:3000/api/ai-bridge/screenshot \
  -H 'Content-Type: application/json' \
  -d '{"selector": "#main-content"}' | jq -r '.screenshot' | base64 -d > /tmp/screenshot.png
```

## 操作後のフロー

1. 全てのアクションはレスポンスに `screenshot`（base64 PNG）を含む
2. レスポンスからスクリーンショットを取り出してファイルに保存する
3. Readツールで画像ファイルを確認し、UIの状態を視覚的に把握する
4. `success` が `false` の場合は `error` フィールドでエラー原因を確認する

## 引数による操作ショートカット

`$ARGUMENTS` の最初のワードに応じて操作を実行する:

- `screenshot` → 画面のスクリーンショットを取得して表示
- `click {actionId}` → 指定アクションをクリック
- `type {actionId} {text}` → 指定フィールドにテキスト入力
- `navigate {url}` → 指定URLに遷移
- `actions` → 利用可能なアクション一覧を表示
- 引数なし → まずアクション一覧を表示し、次にスクリーンショットを取得
