import { stringify } from 'yaml';
import type { ScanResult, ActionEntry } from '../shared/types.js';

export interface OpenApiGeneratorOptions {
  scanResult: ScanResult;
  serverUrl?: string;
}

export function generateOpenApiSpec(options: OpenApiGeneratorOptions): string {
  const { scanResult } = options;
  const serverUrl = options.serverUrl || 'http://localhost:3000';

  const spec: Record<string, unknown> = {
    openapi: '3.1.0',
    info: {
      title: 'next-ai-bridge - Browser Actions API',
      version: '1.0.0',
      description:
        'Auto-generated API for interacting with the browser UI. Each endpoint triggers a user action and returns a screenshot of the result.',
    },
    servers: [{ url: serverUrl, description: 'Next.js dev server' }],
    paths: {} as Record<string, unknown>,
    components: {
      schemas: {
        ActionResult: {
          type: 'object',
          properties: {
            success: { type: 'boolean' },
            actionId: { type: 'string' },
            action: { type: 'string' },
            timestamp: { type: 'number' },
            screenshot: {
              type: 'string',
              description: 'Base64 encoded PNG screenshot of the page after the action',
            },
            pageUrl: { type: 'string' },
            error: { type: 'string' },
          },
          required: ['success', 'timestamp', 'screenshot'],
        },
      },
    },
  };

  const paths = spec.paths as Record<string, unknown>;

  // Action endpoints
  for (const action of scanResult.actions) {
    const path = `/api/ai-bridge/actions/${action.id}`;
    paths[path] = {
      post: buildActionOperation(action),
    };
  }

  // Screenshot endpoint
  paths['/api/ai-bridge/screenshot'] = {
    post: {
      summary: 'Capture a screenshot of the current page',
      operationId: 'screenshot',
      requestBody: {
        content: {
          'application/json': {
            schema: {
              type: 'object',
              properties: {
                selector: {
                  type: 'string',
                  description: 'CSS selector to capture a specific element instead of the full page',
                },
                fullPage: {
                  type: 'boolean',
                  default: true,
                  description: 'Whether to capture the full page',
                },
              },
            },
          },
        },
      },
      responses: {
        '200': {
          description: 'Screenshot captured successfully',
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/ActionResult' },
            },
          },
        },
      },
    },
  };

  // Navigate endpoint
  paths['/api/ai-bridge/navigate'] = {
    post: {
      summary: 'Navigate the browser to a different page',
      operationId: 'navigate',
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: {
              type: 'object',
              required: ['url'],
              properties: {
                url: {
                  type: 'string',
                  description: 'URL or path to navigate to (e.g., "/about" or "http://localhost:3000/about")',
                },
              },
            },
          },
        },
      },
      responses: {
        '200': {
          description: 'Navigation completed',
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/ActionResult' },
            },
          },
        },
      },
    },
  };

  // Actions list endpoint
  paths['/api/ai-bridge/actions'] = {
    get: {
      summary: 'List all available actions',
      operationId: 'listActions',
      responses: {
        '200': {
          description: 'List of all registered actions',
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  count: { type: 'number' },
                  actions: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: {
                        id: { type: 'string' },
                        type: { type: 'string' },
                        description: { type: 'string' },
                        pageRoute: { type: 'string' },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  };

  // Health endpoint
  paths['/api/ai-bridge/health'] = {
    get: {
      summary: 'Check bridge server and browser connection status',
      operationId: 'healthCheck',
      responses: {
        '200': {
          description: 'Health status',
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  bridge: { type: 'string', enum: ['connected', 'disconnected'] },
                  browser: { type: 'string', enum: ['connected', 'disconnected'] },
                },
              },
            },
          },
        },
      },
    },
  };

  // Spec endpoint
  paths['/api/ai-bridge/spec'] = {
    get: {
      summary: 'Get this OpenAPI specification',
      operationId: 'getSpec',
      responses: {
        '200': {
          description: 'OpenAPI YAML specification',
          content: {
            'text/yaml': {
              schema: { type: 'string' },
            },
          },
        },
      },
    },
  };

  return stringify(spec, { lineWidth: 120 });
}

function buildActionOperation(action: ActionEntry): Record<string, unknown> {
  const operation: Record<string, unknown> = {
    summary: action.description,
    operationId: `${action.type}_${action.id}`,
    description: `Page: ${action.pageRoute} | Element: <${action.elementTag}> | Selector: ${action.selector}`,
  };

  if (action.parameters.length > 0) {
    operation.requestBody = {
      required: action.parameters.some((p) => p.required),
      content: {
        'application/json': {
          schema: {
            type: 'object',
            required: action.parameters.filter((p) => p.required).map((p) => p.name),
            properties: Object.fromEntries(
              action.parameters.map((p) => [
                p.name,
                {
                  type: p.type,
                  description: p.description,
                  ...(p.default !== undefined ? { default: p.default } : {}),
                },
              ]),
            ),
          },
        },
      },
    };
  }

  operation.responses = {
    '200': {
      description: 'Action executed successfully. Returns screenshot of the result.',
      content: {
        'application/json': {
          schema: { $ref: '#/components/schemas/ActionResult' },
        },
      },
    },
    '502': {
      description: 'Bridge server unreachable or browser not connected',
    },
  };

  return operation;
}
