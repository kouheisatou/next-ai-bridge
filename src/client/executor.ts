import { captureScreenshot } from './screenshot.js';
import type { ActionResponse } from '../shared/types.js';
import type { ServerMessage } from '../shared/protocol.js';

const SCREENSHOT_DELAY = 300; // ms to wait after action for UI to settle

function findElement(selector: string): HTMLElement {
  const el = document.querySelector(selector) as HTMLElement;
  if (!el) {
    throw new Error(`Element not found: ${selector}`);
  }
  return el;
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// React-compatible input value setter
function setNativeValue(element: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const valueSetter = Object.getOwnPropertyDescriptor(
    Object.getPrototypeOf(element),
    'value',
  )?.set;

  if (valueSetter) {
    valueSetter.call(element, value);
  } else {
    element.value = value;
  }

  element.dispatchEvent(new Event('input', { bubbles: true }));
  element.dispatchEvent(new Event('change', { bubbles: true }));
}

async function executeClick(selector: string): Promise<void> {
  const el = findElement(selector);
  // Scroll into view first
  el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  await wait(100);

  // Dispatch full mouse event sequence for framework compatibility
  el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
  el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true }));
  el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
}

async function executeType(
  selector: string,
  params: Record<string, unknown>,
): Promise<void> {
  const el = findElement(selector) as HTMLInputElement | HTMLTextAreaElement;
  el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  el.focus();
  await wait(50);

  const text = String(params.text || '');
  const clear = params.clear !== false;

  if (clear) {
    setNativeValue(el, '');
    await wait(10);
  }

  setNativeValue(el, clear ? text : el.value + text);
}

async function executeScroll(
  selector: string | undefined,
  params: Record<string, unknown>,
): Promise<void> {
  const direction = String(params.direction || 'down');
  const amount = Number(params.amount) || 300;

  const scrollOptions: ScrollToOptions = { behavior: 'smooth' };

  switch (direction) {
    case 'up':
      scrollOptions.top = -amount;
      break;
    case 'down':
      scrollOptions.top = amount;
      break;
    case 'left':
      scrollOptions.left = -amount;
      break;
    case 'right':
      scrollOptions.left = amount;
      break;
  }

  if (selector) {
    const el = findElement(selector);
    el.scrollBy(scrollOptions);
  } else {
    window.scrollBy(scrollOptions);
  }
}

async function executeSelect(
  selector: string,
  params: Record<string, unknown>,
): Promise<void> {
  const el = findElement(selector) as HTMLSelectElement;
  const value = String(params.value || '');

  el.scrollIntoView({ behavior: 'smooth', block: 'center' });

  // Use native value setter for React compatibility
  const valueSetter = Object.getOwnPropertyDescriptor(
    HTMLSelectElement.prototype,
    'value',
  )?.set;

  if (valueSetter) {
    valueSetter.call(el, value);
  } else {
    el.value = value;
  }

  el.dispatchEvent(new Event('change', { bubbles: true }));
}

async function executeHover(selector: string): Promise<void> {
  const el = findElement(selector);
  el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  await wait(50);

  el.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
  el.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
}

async function executeNavigate(params: Record<string, unknown>): Promise<void> {
  const url = String(params.url || '/');

  // Try to use Next.js router if available
  try {
    // App Router
    const { useRouter } = await import('next/navigation');
    // This won't work outside a component, so fall back
    throw new Error('Cannot use hook outside component');
  } catch {
    // Fallback: direct navigation
    if (url.startsWith('http')) {
      window.location.href = url;
    } else {
      window.location.pathname = url;
    }
  }

  // Wait for navigation to complete
  await wait(1000);
}

export async function executeCommand(command: ServerMessage & { type: 'execute' }): Promise<ActionResponse> {
  const { action, actionId, selector, params, requestId } = command;

  try {
    switch (action) {
      case 'click':
        if (!selector) throw new Error('Missing selector for click action');
        await executeClick(selector);
        break;

      case 'type':
        if (!selector) throw new Error('Missing selector for type action');
        await executeType(selector, params || {});
        break;

      case 'scroll':
        await executeScroll(selector, params || {});
        break;

      case 'select':
        if (!selector) throw new Error('Missing selector for select action');
        await executeSelect(selector, params || {});
        break;

      case 'hover':
        if (!selector) throw new Error('Missing selector for hover action');
        await executeHover(selector);
        break;

      case 'navigate':
        await executeNavigate(params || {});
        break;

      case 'screenshot':
        // Just take a screenshot without performing an action
        break;

      default:
        throw new Error(`Unknown action: ${action}`);
    }

    // Wait for UI to settle
    await wait(SCREENSHOT_DELAY);

    // Capture screenshot
    const screenshotResult = await captureScreenshot({
      selector: action === 'screenshot' ? (params?.selector as string) : undefined,
      fullPage: action === 'screenshot' ? (params?.fullPage as boolean) ?? true : true,
    });

    return {
      success: true,
      actionId: actionId || '',
      action,
      timestamp: Date.now(),
      screenshot: screenshotResult.screenshot,
      pageUrl: window.location.href,
    };
  } catch (err) {
    // Try to capture screenshot even on error
    let screenshot = '';
    try {
      const result = await captureScreenshot({ fullPage: true });
      screenshot = result.screenshot;
    } catch {
      // Ignore screenshot failure
    }

    return {
      success: false,
      actionId: actionId || '',
      action,
      timestamp: Date.now(),
      screenshot,
      pageUrl: window.location.href,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
