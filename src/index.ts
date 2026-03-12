// Public API
export { AiBridgeProvider } from './client/provider.js';
export { BridgeClient, bridgeClient } from './server/bridge-client.js';
export { generate } from './cli/generate.js';
export { startBridgeServer } from './server/bridge-server.js';

// Types
export type {
  ActionEntry,
  ActionResponse,
  ActionType,
  ScanResult,
  PageInfo,
  ParameterDef,
  ExecuteCommand,
  ScreenshotOptions,
  NavigateOptions,
} from './shared/types.js';

export type {
  BridgeRequest,
  BridgeResponse,
} from './shared/protocol.js';

export { DEFAULT_BRIDGE_PORT, DEFAULT_NEXT_PORT } from './shared/protocol.js';
