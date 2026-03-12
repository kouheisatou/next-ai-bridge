import { DEFAULT_BRIDGE_PORT } from '../shared/protocol.js';
import type { BridgeRequest, BridgeResponse } from '../shared/protocol.js';

/**
 * Client for communicating with the bridge server from Next.js API routes.
 * Used by the generated route files.
 */
export class BridgeClient {
  private baseUrl: string;

  constructor(baseUrl?: string) {
    this.baseUrl = baseUrl || process.env.AI_BRIDGE_URL || `http://localhost:${DEFAULT_BRIDGE_PORT}`;
  }

  async execute(request: BridgeRequest): Promise<BridgeResponse> {
    const response = await fetch(`${this.baseUrl}/__bridge/execute`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(request),
    });

    if (!response.ok) {
      const error = await response.json().catch(() => ({ error: 'Bridge request failed' }));
      return {
        success: false,
        action: request.action,
        actionId: request.actionId,
        timestamp: Date.now(),
        screenshot: '',
        pageUrl: '',
        error: error.error || `Bridge returned ${response.status}`,
      };
    }

    return response.json();
  }

  async health(): Promise<{ bridge: string; browser: string }> {
    const response = await fetch(`${this.baseUrl}/__bridge/health`);
    return response.json();
  }
}

// Singleton instance for use in generated routes
export const bridgeClient = new BridgeClient();
