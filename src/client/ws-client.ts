import type { ServerMessage, ClientMessage } from '../shared/protocol.js';
import type { ActionResponse } from '../shared/types.js';
import { DEFAULT_BRIDGE_PORT } from '../shared/protocol.js';

export type CommandHandler = (command: ServerMessage & { type: 'execute' }) => Promise<ActionResponse>;

export interface WsClientOptions {
  port?: number;
  onCommand: CommandHandler;
  onConnect?: () => void;
  onDisconnect?: () => void;
}

export function createWsClient(options: WsClientOptions) {
  const port = options.port || DEFAULT_BRIDGE_PORT;
  let ws: WebSocket | null = null;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let isDestroyed = false;

  function connect() {
    if (isDestroyed) return;

    try {
      ws = new WebSocket(`ws://localhost:${port}`);
    } catch {
      scheduleReconnect();
      return;
    }

    ws.onopen = () => {
      console.log('[ai-bridge] Connected to bridge server');
      options.onConnect?.();
    };

    ws.onmessage = async (event) => {
      try {
        const message: ServerMessage = JSON.parse(event.data as string);

        if (message.type === 'execute') {
          const result = await options.onCommand(message);
          sendResult(message.requestId, result);
        }

        if (message.type === 'request-registry') {
          // Provider will handle this via onConnect callback
          options.onConnect?.();
        }
      } catch (err) {
        console.error('[ai-bridge] Error handling message:', err);
      }
    };

    ws.onclose = () => {
      console.log('[ai-bridge] Disconnected from bridge server');
      options.onDisconnect?.();
      scheduleReconnect();
    };

    ws.onerror = () => {
      // onclose will fire after this
    };
  }

  function sendResult(requestId: string, result: ActionResponse) {
    if (!ws || ws.readyState !== WebSocket.OPEN) return;

    const message: ClientMessage = {
      type: 'action-result',
      requestId,
      result,
    };
    ws.send(JSON.stringify(message));
  }

  function sendPageInfo(url: string, title: string) {
    if (!ws || ws.readyState !== WebSocket.OPEN) return;

    const message: ClientMessage = {
      type: 'page-info',
      url,
      title,
    };
    ws.send(JSON.stringify(message));
  }

  function scheduleReconnect() {
    if (isDestroyed || reconnectTimer) return;
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      connect();
    }, 3000);
  }

  function disconnect() {
    isDestroyed = true;
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    if (ws) {
      ws.close();
      ws = null;
    }
  }

  // Start connecting
  connect();

  return {
    sendPageInfo,
    disconnect,
  };
}
