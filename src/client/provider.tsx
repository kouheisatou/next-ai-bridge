'use client';

import { useEffect, useRef } from 'react';
import { createWsClient } from './ws-client.js';
import { executeCommand } from './executor.js';
import { DEFAULT_BRIDGE_PORT } from '../shared/protocol.js';

interface AiBridgeProviderProps {
  children: React.ReactNode;
  port?: number;
}

export function AiBridgeProvider({ children, port = DEFAULT_BRIDGE_PORT }: AiBridgeProviderProps) {
  const initialized = useRef(false);

  useEffect(() => {
    // Only run in browser and only once
    if (typeof window === 'undefined') return;
    if (initialized.current) return;
    initialized.current = true;

    // Only activate in development
    if (process.env.NODE_ENV !== 'development') {
      return;
    }

    console.log('[ai-bridge] Initializing...');

    const client = createWsClient({
      port,
      onCommand: executeCommand,
      onConnect: () => {
        // Send current page info when connected
        client.sendPageInfo(window.location.href, document.title);
      },
    });

    // Listen for page navigation (SPA)
    const originalPushState = history.pushState.bind(history);
    const originalReplaceState = history.replaceState.bind(history);

    history.pushState = function (...args) {
      originalPushState(...args);
      setTimeout(() => {
        client.sendPageInfo(window.location.href, document.title);
      }, 500);
    };

    history.replaceState = function (...args) {
      originalReplaceState(...args);
      setTimeout(() => {
        client.sendPageInfo(window.location.href, document.title);
      }, 500);
    };

    window.addEventListener('popstate', () => {
      setTimeout(() => {
        client.sendPageInfo(window.location.href, document.title);
      }, 500);
    });

    return () => {
      client.disconnect();
      history.pushState = originalPushState;
      history.replaceState = originalReplaceState;
    };
  }, [port]);

  return <>{children}</>;
}
