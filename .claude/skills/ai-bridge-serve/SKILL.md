---
name: ai-bridge-serve
description: "next-ai-bridgeのWebSocketブリッジサーバーを起動する。ブラウザ操作を行う前に、このサーバーが起動している必要がある。"
argument-hint: "[--port <number>]"
allowed-tools: Bash(npx next-ai-bridge serve *), Bash(lsof -i *), Bash(curl *)
---

# next-ai-bridge ブリッジサーバー起動

WebSocketブリッジサーバーを起動する。このサーバーは、Next.js API Routeからの操作リクエストをWebSocket経由でブラウザに中継する。

## 手順

1. まずポート3100が既に使用されていないか確認する:

```bash
lsof -i :3100 || true
```

2. ブリッジサーバーをバックグラウンドで起動する:

```bash
npx next-ai-bridge serve $ARGUMENTS
```

3. 起動後、ヘルスチェックで正常稼働を確認する:

```bash
curl -s http://localhost:3100/__bridge/health
```

## 前提条件

- `npx next-ai-bridge generate` でコード生成が完了していること
- Next.js開発サーバー (`npm run dev`) が起動していること
- ブラウザでNext.jsアプリを開いていること（`<AiBridgeProvider>`が読み込まれてWebSocket接続が確立する）

## ヘルスチェックの読み方

```json
{
  "bridge": "connected",           // ブリッジサーバー自体の状態
  "browser": "connected",          // ブラウザのWebSocket接続状態
  "pendingRequests": 0             // 処理中のリクエスト数
}
```

`browser` が `disconnected` の場合、ブラウザでページを開くか、リロードする必要がある。
