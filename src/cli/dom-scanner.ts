import type { ActionEntry, ActionType, ScanResult, PageInfo } from '../shared/types.js';
import { DEFAULT_NEXT_PORT } from '../shared/protocol.js';

// DOM scanner uses a headless browser to detect dynamic interactive elements
// This complements the AST scanner by finding elements that are rendered dynamically

const INTERACTIVE_SELECTORS = [
  'button',
  'a[href]',
  'input',
  'textarea',
  'select',
  '[role="button"]',
  '[role="link"]',
  '[role="tab"]',
  '[role="menuitem"]',
  '[role="checkbox"]',
  '[role="radio"]',
  '[onclick]',
  '[data-action]',
].join(', ');

interface DomScannerOptions {
  baseUrl?: string;
  routes?: string[];
}

interface DomElement {
  tag: string;
  id: string;
  name: string;
  type: string;
  role: string;
  ariaLabel: string;
  placeholder: string;
  textContent: string;
  href: string;
  dataAction: string;
  dataActionType: string;
  dataActionLabel: string;
  selector: string;
}

function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 50);
}

function determineActionType(el: DomElement): ActionType {
  const tag = el.tag.toLowerCase();

  if (el.dataActionType && isActionType(el.dataActionType)) {
    return el.dataActionType;
  }

  if (tag === 'input') {
    const inputType = el.type || 'text';
    if (['submit', 'button', 'reset', 'checkbox', 'radio'].includes(inputType)) {
      return 'click';
    }
    return 'type';
  }
  if (tag === 'textarea') return 'type';
  if (tag === 'select') return 'select';
  if (tag === 'a') return 'click';
  if (tag === 'button') return 'click';

  if (el.role && ['button', 'link', 'tab', 'menuitem', 'checkbox', 'radio'].includes(el.role)) {
    return 'click';
  }

  return 'click';
}

function isActionType(value: string): value is ActionType {
  return ['click', 'type', 'scroll', 'select', 'hover'].includes(value);
}

function generateLabel(el: DomElement): string {
  return (
    el.ariaLabel ||
    el.dataActionLabel ||
    el.dataAction ||
    el.name ||
    el.placeholder ||
    el.textContent.trim().slice(0, 30) ||
    el.type ||
    el.tag
  );
}

function generateId(el: DomElement, actionType: ActionType): string {
  const tag = el.tag === 'a' ? 'link' : el.tag;
  const label = slugify(generateLabel(el));
  if (!label) return tag;
  return `${tag}_${label}`;
}

export async function scanDom(options: DomScannerOptions = {}): Promise<ScanResult> {
  const baseUrl = options.baseUrl || `http://localhost:${DEFAULT_NEXT_PORT}`;
  const routes = options.routes || ['/'];

  // Dynamically import puppeteer - it's an optional dependency
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let puppeteer: any;
  try {
    // @ts-expect-error puppeteer is an optional peer dependency
    puppeteer = await import('puppeteer');
  } catch {
    console.error('DOM scanning requires puppeteer. Install it with: npm install -D puppeteer');
    return { actions: [], pages: [], scannedAt: new Date().toISOString() };
  }

  const launch = puppeteer.default?.launch || puppeteer.launch;
  const browser = await launch({ headless: true });
  const allActions: ActionEntry[] = [];
  const pages: PageInfo[] = [];

  try {
    for (const route of routes) {
      const page = await browser.newPage();
      const url = `${baseUrl}${route}`;

      try {
        await page.goto(url, { waitUntil: 'networkidle2', timeout: 15000 });
      } catch (err) {
        console.warn(`Failed to load ${url}: ${err}`);
        await page.close();
        continue;
      }

      // Wait for dynamic content
      await new Promise((r) => setTimeout(r, 1000));

      // Extract interactive elements from the DOM
      const elements: DomElement[] = await page.evaluate((selectors: string) => {
        const els = document.querySelectorAll(selectors);
        return Array.from(els).map((el: Element) => {
          const htmlEl = el as HTMLElement;

          // Build a CSS selector for this element
          let selector = '';
          if (el.id) {
            selector = `#${el.id}`;
          } else if (el.getAttribute('data-action')) {
            selector = `[data-action="${el.getAttribute('data-action')}"]`;
          } else if (el.getAttribute('name')) {
            selector = `${el.tagName.toLowerCase()}[name="${el.getAttribute('name')}"]`;
          } else if (el.getAttribute('aria-label')) {
            selector = `${el.tagName.toLowerCase()}[aria-label="${el.getAttribute('aria-label')}"]`;
          } else {
            // Generate a path-based selector
            const path: string[] = [];
            let current: Element | null = el;
            while (current && current !== document.body) {
              const parent: Element | null = current.parentElement;
              if (parent) {
                const siblings = Array.from(parent.children).filter(
                  (s: Element) => s.tagName === current!.tagName,
                );
                if (siblings.length > 1) {
                  const index = siblings.indexOf(current) + 1;
                  path.unshift(`${current.tagName.toLowerCase()}:nth-of-type(${index})`);
                } else {
                  path.unshift(current.tagName.toLowerCase());
                }
              }
              current = parent;
            }
            selector = path.join(' > ');
          }

          return {
            tag: el.tagName.toLowerCase(),
            id: el.id || '',
            name: el.getAttribute('name') || '',
            type: el.getAttribute('type') || '',
            role: el.getAttribute('role') || '',
            ariaLabel: el.getAttribute('aria-label') || '',
            placeholder: el.getAttribute('placeholder') || '',
            textContent: (htmlEl.textContent || '').trim().slice(0, 50),
            href: el.getAttribute('href') || '',
            dataAction: el.getAttribute('data-action') || '',
            dataActionType: el.getAttribute('data-action-type') || '',
            dataActionLabel: el.getAttribute('data-action-label') || '',
            selector,
          };
        });
      }, INTERACTIVE_SELECTORS);

      const routeActions: ActionEntry[] = elements.map((el) => {
        const actionType = determineActionType(el);
        const id = generateId(el, actionType);
        const label = generateLabel(el);
        const tag = el.tag === 'a' ? 'link' : el.tag;

        return {
          id,
          type: actionType,
          elementTag: el.tag,
          description: `${actionType === 'click' ? 'Click' : actionType === 'type' ? 'Type into' : actionType === 'select' ? 'Select from' : 'Interact with'} ${tag}: "${label}"`,
          parameters: getParametersForActionType(actionType),
          pageRoute: route,
          selector: el.selector,
        };
      });

      // Deduplicate IDs within this page
      const idCounts = new Map<string, number>();
      const deduped = routeActions.map((action) => {
        const count = idCounts.get(action.id) || 0;
        idCounts.set(action.id, count + 1);
        if (count > 0) {
          return { ...action, id: `${action.id}_${count}` };
        }
        return action;
      });

      allActions.push(...deduped);
      pages.push({ route, sourceFile: '', actionCount: deduped.length });

      await page.close();
    }
  } finally {
    await browser.close();
  }

  return {
    actions: allActions,
    pages,
    scannedAt: new Date().toISOString(),
  };
}

function getParametersForActionType(actionType: ActionType) {
  switch (actionType) {
    case 'type':
      return [
        { name: 'text', type: 'string' as const, required: true, description: 'Text to type' },
        { name: 'clear', type: 'boolean' as const, required: false, description: 'Clear existing text first', default: true },
      ];
    case 'scroll':
      return [
        { name: 'direction', type: 'string' as const, required: true, description: 'Scroll direction: up, down, left, right' },
        { name: 'amount', type: 'number' as const, required: false, description: 'Scroll amount in pixels', default: 300 },
      ];
    case 'select':
      return [{ name: 'value', type: 'string' as const, required: true, description: 'Value to select' }];
    default:
      return [];
  }
}
