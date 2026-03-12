// Action types that can be performed on UI elements
export type ActionType = 'click' | 'type' | 'scroll' | 'select' | 'hover';

// Parameter definition for actions that require input
export interface ParameterDef {
  name: string;
  type: 'string' | 'number' | 'boolean';
  required: boolean;
  description?: string;
  default?: string | number | boolean;
}

// A discovered interactive element from AST or DOM scanning
export interface ActionEntry {
  id: string;
  type: ActionType;
  elementTag: string;
  description: string;
  parameters: ParameterDef[];
  // Source location (from AST scan)
  sourceFile?: string;
  sourceLine?: number;
  // Page route where this action exists
  pageRoute: string;
  // CSS selector to find the element at runtime
  selector: string;
}

// Result of scanning source code or DOM
export interface ScanResult {
  actions: ActionEntry[];
  pages: PageInfo[];
  scannedAt: string;
}

export interface PageInfo {
  route: string;
  sourceFile: string;
  actionCount: number;
}

// Response from executing an action via the bridge
export interface ActionResponse {
  success: boolean;
  actionId: string;
  action: string;
  timestamp: number;
  screenshot: string; // base64 PNG
  pageUrl: string;
  error?: string;
}

// Command sent from bridge server to browser
export interface ExecuteCommand {
  action: ActionType | 'screenshot' | 'navigate';
  actionId?: string;
  selector?: string;
  params?: Record<string, unknown>;
}

// Screenshot options
export interface ScreenshotOptions {
  selector?: string;
  fullPage?: boolean;
}

// Navigate options
export interface NavigateOptions {
  url: string;
}
