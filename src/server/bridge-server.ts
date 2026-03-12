import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import { randomUUID } from 'node:crypto';
import type { ServerMessage, ClientMessage, BridgeRequest, BridgeResponse } from '../shared/protocol.js';
import { DEFAULT_BRIDGE_PORT } from '../shared/protocol.js';

interface PendingRequest {
  resolve: (response: BridgeResponse) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

export interface BridgeServerOptions {
  port?: number;
  timeout?: number; // ms, default 30000
}

export function startBridgeServer(options: BridgeServerOptions = {}): void {
  const port = options.port || DEFAULT_BRIDGE_PORT;
  const timeout = options.timeout || 30000;

  let browserSocket: WebSocket | null = null;
  const pendingRequests = new Map<string, PendingRequest>();

  const httpServer = createServer((req, res) => {
    handleHttpRequest(req, res);
  });

  const wss = new WebSocketServer({ server: httpServer });

  // Handle WebSocket connections from the browser
  wss.on('connection', (ws) => {
    if (browserSocket && browserSocket.readyState === WebSocket.OPEN) {
      console.log('  [bridge] New browser connection replacing existing one');
      browserSocket.close();
    }

    browserSocket = ws;
    console.log('  [bridge] Browser connected');

    ws.on('message', (data) => {
      try {
        const message: ClientMessage = JSON.parse(data.toString());
        handleClientMessage(message);
      } catch (err) {
        console.error('  [bridge] Invalid message from browser:', err);
      }
    });

    ws.on('close', () => {
      console.log('  [bridge] Browser disconnected');
      if (browserSocket === ws) {
        browserSocket = null;
      }
      // Reject all pending requests
      for (const [id, pending] of pendingRequests) {
        clearTimeout(pending.timer);
        pending.reject(new Error('Browser disconnected'));
        pendingRequests.delete(id);
      }
    });

    ws.on('error', (err) => {
      console.error('  [bridge] WebSocket error:', err);
    });
  });

  function handleClientMessage(message: ClientMessage) {
    if (message.type === 'action-result') {
      const pending = pendingRequests.get(message.requestId);
      if (pending) {
        clearTimeout(pending.timer);
        pendingRequests.delete(message.requestId);
        pending.resolve(message.result);
      }
    }
    // registry-sync, registry-update, page-info can be logged/stored if needed
  }

  function executeOnBrowser(request: BridgeRequest): Promise<BridgeResponse> {
    return new Promise((resolve, reject) => {
      if (!browserSocket || browserSocket.readyState !== WebSocket.OPEN) {
        reject(new Error('No browser connected. Open your Next.js app in a browser with <AiBridgeProvider>.'));
        return;
      }

      const requestId = randomUUID();
      const timer = setTimeout(() => {
        pendingRequests.delete(requestId);
        reject(new Error(`Action timed out after ${timeout}ms`));
      }, timeout);

      pendingRequests.set(requestId, { resolve, reject, timer });

      const message: ServerMessage = {
        type: 'execute',
        requestId,
        action: request.action,
        actionId: request.actionId,
        selector: request.selector,
        params: request.params,
      };

      browserSocket.send(JSON.stringify(message));
    });
  }

  function handleHttpRequest(req: IncomingMessage, res: ServerResponse) {
    // CORS headers for Next.js API routes calling the bridge
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    const url = new URL(req.url || '/', `http://localhost:${port}`);

    // Health check
    if (url.pathname === '/__bridge/health' && req.method === 'GET') {
      const status = {
        bridge: 'connected',
        browser: browserSocket && browserSocket.readyState === WebSocket.OPEN ? 'connected' : 'disconnected',
        pendingRequests: pendingRequests.size,
      };
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(status));
      return;
    }

    // Execute action
    if (url.pathname === '/__bridge/execute' && req.method === 'POST') {
      let body = '';
      req.on('data', (chunk) => {
        body += chunk;
      });
      req.on('end', async () => {
        try {
          const request: BridgeRequest = JSON.parse(body);
          const result = await executeOnBrowser(request);
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify(result));
        } catch (err) {
          const errorMessage = err instanceof Error ? err.message : String(err);
          const statusCode = errorMessage.includes('No browser') ? 503 : errorMessage.includes('timed out') ? 504 : 500;
          res.writeHead(statusCode, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              success: false,
              error: errorMessage,
              timestamp: Date.now(),
            }),
          );
        }
      });
      return;
    }

    // 404
    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Not found' }));
  }

  httpServer.listen(port, () => {
    console.log(`  [bridge] Bridge server listening on http://localhost:${port}`);
    console.log(`  [bridge] Waiting for browser connection...`);
  });
}
