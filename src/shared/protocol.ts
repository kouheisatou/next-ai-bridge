import type { ActionEntry, ActionResponse } from './types.js';

// Messages sent from bridge server to browser (via WebSocket)
export type ServerMessage =
  | {
      type: 'execute';
      requestId: string;
      action: string;
      actionId?: string;
      selector?: string;
      params?: Record<string, unknown>;
    }
  | {
      type: 'request-registry';
    };

// Messages sent from browser to bridge server (via WebSocket)
export type ClientMessage =
  | {
      type: 'action-result';
      requestId: string;
      result: ActionResponse;
    }
  | {
      type: 'registry-sync';
      actions: ActionEntry[];
      pageUrl: string;
      pageTitle: string;
    }
  | {
      type: 'registry-update';
      added: ActionEntry[];
      removed: string[];
      pageUrl: string;
    }
  | {
      type: 'page-info';
      url: string;
      title: string;
    };

// Bridge server internal HTTP API (called by generated Next.js API routes)
export interface BridgeRequest {
  action: string;
  actionId?: string;
  selector?: string;
  params?: Record<string, unknown>;
}

export interface BridgeResponse {
  success: boolean;
  actionId?: string;
  action: string;
  timestamp: number;
  screenshot: string;
  pageUrl: string;
  error?: string;
}

// Default ports
export const DEFAULT_BRIDGE_PORT = 3100;
export const DEFAULT_NEXT_PORT = 3000;
