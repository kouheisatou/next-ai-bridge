import ts from 'typescript';
import { readFileSync } from 'node:fs';
import { resolve, relative } from 'node:path';
import type { ActionEntry, ActionType, ParameterDef, ScanResult, PageInfo } from '../shared/types.js';

// Interactive HTML elements and their default action types
const ELEMENT_ACTION_MAP: Record<string, ActionType> = {
  button: 'click',
  a: 'click',
  input: 'type',
  textarea: 'type',
  select: 'select',
};

// Role attributes that imply interactivity
const INTERACTIVE_ROLES: Record<string, ActionType> = {
  button: 'click',
  link: 'click',
  tab: 'click',
  menuitem: 'click',
  checkbox: 'click',
  radio: 'click',
  switch: 'click',
  slider: 'scroll',
};

interface ScannedElement {
  tag: string;
  actionType: ActionType;
  label: string;
  props: Record<string, string | undefined>;
  line: number;
  sourceFile: string;
}

function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 50);
}

function generateActionId(element: ScannedElement): string {
  const role = element.tag === 'a' ? 'link' : element.tag;
  const label = slugify(element.label);
  if (!label) {
    return `${role}_${element.line}`;
  }
  return `${role}_${label}`;
}

function getParametersForType(actionType: ActionType, props: Record<string, string | undefined>): ParameterDef[] {
  switch (actionType) {
    case 'type':
      return [
        { name: 'text', type: 'string', required: true, description: 'Text to type into the field' },
        { name: 'clear', type: 'boolean', required: false, description: 'Clear existing text before typing', default: true },
      ];
    case 'scroll':
      return [
        { name: 'direction', type: 'string', required: true, description: 'Scroll direction: up, down, left, right' },
        { name: 'amount', type: 'number', required: false, description: 'Scroll amount in pixels', default: 300 },
      ];
    case 'select':
      return [
        { name: 'value', type: 'string', required: true, description: 'Value to select' },
      ];
    default:
      return [];
  }
}

function buildSelector(element: ScannedElement): string {
  const { tag, props } = element;

  // Prefer data-action attribute
  if (props['data-action']) {
    return `[data-action="${props['data-action']}"]`;
  }

  // Use id if available
  if (props['id']) {
    return `#${props['id']}`;
  }

  // Use name attribute for form elements
  if (props['name'] && (tag === 'input' || tag === 'textarea' || tag === 'select')) {
    return `${tag}[name="${props['name']}"]`;
  }

  // Use aria-label
  if (props['aria-label']) {
    return `${tag}[aria-label="${props['aria-label']}"]`;
  }

  // Use type + placeholder for inputs
  if (tag === 'input' && props['placeholder']) {
    const typeAttr = props['type'] ? `[type="${props['type']}"]` : '';
    return `input${typeAttr}[placeholder="${props['placeholder']}"]`;
  }

  // Use href for links
  if (tag === 'a' && props['href']) {
    return `a[href="${props['href']}"]`;
  }

  // Use role
  if (props['role']) {
    return `${tag}[role="${props['role']}"]`;
  }

  // Fallback: tag with text content hint via data attribute
  return `${tag}`;
}

function extractLabel(tag: string, props: Record<string, string | undefined>, children: string): string {
  // Priority: aria-label > data-action-label > name > placeholder > children text > type
  return (
    props['aria-label'] ||
    props['data-action-label'] ||
    props['data-action'] ||
    props['name'] ||
    props['placeholder'] ||
    children ||
    props['type'] ||
    tag
  );
}

function getStringLiteralValue(node: ts.Node): string | undefined {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
    return node.text;
  }
  if (ts.isJsxExpression(node) && node.expression && ts.isStringLiteral(node.expression)) {
    return node.expression.text;
  }
  return undefined;
}

function scanJsxElement(
  node: ts.JsxOpeningElement | ts.JsxSelfClosingElement,
  sourceFile: ts.SourceFile,
  filePath: string,
): ScannedElement | null {
  const tagName = node.tagName.getText(sourceFile).toLowerCase();

  // Check if it's a known interactive element
  let actionType = ELEMENT_ACTION_MAP[tagName];

  // Collect props
  const props: Record<string, string | undefined> = {};
  let hasInteractiveHandler = false;

  for (const attr of node.attributes.properties) {
    if (!ts.isJsxAttribute(attr) || !attr.name) continue;

    const propName = attr.name.getText(sourceFile);
    let propValue: string | undefined;

    if (attr.initializer) {
      propValue = getStringLiteralValue(attr.initializer);
    }

    props[propName] = propValue;

    // Check for interactive handlers
    if (propName === 'onClick' || propName === 'onPress') {
      hasInteractiveHandler = true;
      if (!actionType) actionType = 'click';
    }
    if (propName === 'onChange' || propName === 'onInput') {
      hasInteractiveHandler = true;
    }
    if (propName === 'onScroll') {
      hasInteractiveHandler = true;
      if (!actionType) actionType = 'scroll';
    }

    // Check role for interactivity
    if (propName === 'role' && propValue && INTERACTIVE_ROLES[propValue]) {
      actionType = INTERACTIVE_ROLES[propValue];
    }

    // Explicit data-action annotation
    if (propName === 'data-action') {
      hasInteractiveHandler = true;
      const dataActionType = props['data-action-type'];
      if (dataActionType && isActionType(dataActionType)) {
        actionType = dataActionType;
      } else if (!actionType) {
        actionType = 'click';
      }
    }
  }

  // Determine input subtype
  if (tagName === 'input') {
    const inputType = props['type'] || 'text';
    if (inputType === 'submit' || inputType === 'button' || inputType === 'reset') {
      actionType = 'click';
    } else if (inputType === 'checkbox' || inputType === 'radio') {
      actionType = 'click';
    } else if (inputType === 'range') {
      actionType = 'scroll';
    }
  }

  // Skip non-interactive elements
  if (!actionType && !hasInteractiveHandler) {
    return null;
  }

  if (!actionType) {
    actionType = 'click';
  }

  // Extract children text for label (simplified - just first text child)
  let childrenText = '';
  if (ts.isJsxElement(node.parent)) {
    for (const child of node.parent.children) {
      if (ts.isJsxText(child)) {
        const text = child.text.trim();
        if (text) {
          childrenText = text;
          break;
        }
      }
    }
  }

  const label = extractLabel(tagName, props, childrenText);
  const line = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1;

  return {
    tag: tagName,
    actionType,
    label,
    props,
    line,
    sourceFile: filePath,
  };
}

function isActionType(value: string): value is ActionType {
  return ['click', 'type', 'scroll', 'select', 'hover'].includes(value);
}

function scanSourceFile(filePath: string, pageRoute: string): ScannedElement[] {
  const content = readFileSync(filePath, 'utf-8');
  const sourceFile = ts.createSourceFile(filePath, content, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);

  const elements: ScannedElement[] = [];

  function visit(node: ts.Node) {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const element = scanJsxElement(node, sourceFile, filePath);
      if (element) {
        elements.push(element);
      }
    }
    ts.forEachChild(node, visit);
  }

  visit(sourceFile);
  return elements;
}

function deduplicateIds(actions: ActionEntry[]): ActionEntry[] {
  const idCounts = new Map<string, number>();

  return actions.map((action) => {
    const count = idCounts.get(action.id) || 0;
    idCounts.set(action.id, count + 1);

    if (count > 0) {
      return { ...action, id: `${action.id}_${count}` };
    }
    return action;
  });
}

export interface AstScannerOptions {
  projectRoot: string;
  pageFiles?: string[];
}

export async function scanProject(options: AstScannerOptions): Promise<ScanResult> {
  const { projectRoot, pageFiles } = options;

  // Find page files if not provided
  const files = pageFiles || (await findPageFiles(projectRoot));

  const allActions: ActionEntry[] = [];
  const pages: PageInfo[] = [];

  for (const file of files) {
    const fullPath = resolve(projectRoot, file);
    const pageRoute = fileToRoute(file);

    const elements = scanSourceFile(fullPath, pageRoute);

    const actions: ActionEntry[] = elements.map((el) => ({
      id: generateActionId(el),
      type: el.actionType,
      elementTag: el.tag,
      description: buildDescription(el),
      parameters: getParametersForType(el.actionType, el.props),
      sourceFile: relative(projectRoot, el.sourceFile),
      sourceLine: el.line,
      pageRoute,
      selector: buildSelector(el),
    }));

    allActions.push(...actions);
    pages.push({
      route: pageRoute,
      sourceFile: file,
      actionCount: actions.length,
    });
  }

  const deduplicated = deduplicateIds(allActions);

  return {
    actions: deduplicated,
    pages,
    scannedAt: new Date().toISOString(),
  };
}

async function findPageFiles(projectRoot: string): Promise<string[]> {
  const { glob } = await import('node:fs/promises');
  const files: string[] = [];

  // App Router pages
  for await (const entry of glob('app/**/page.{tsx,jsx,ts,js}', { cwd: projectRoot })) {
    files.push(entry);
  }

  // Also scan layout files (they may contain nav buttons etc.)
  for await (const entry of glob('app/**/layout.{tsx,jsx,ts,js}', { cwd: projectRoot })) {
    files.push(entry);
  }

  // Pages Router
  for await (const entry of glob('pages/**/*.{tsx,jsx,ts,js}', { cwd: projectRoot })) {
    if (!entry.startsWith('pages/api/')) {
      files.push(entry);
    }
  }

  // Components directory (common interactive components)
  for await (const entry of glob('components/**/*.{tsx,jsx}', { cwd: projectRoot })) {
    files.push(entry);
  }
  for await (const entry of glob('src/components/**/*.{tsx,jsx}', { cwd: projectRoot })) {
    files.push(entry);
  }

  return files;
}

function fileToRoute(file: string): string {
  // app/page.tsx -> /
  // app/about/page.tsx -> /about
  // app/blog/[slug]/page.tsx -> /blog/[slug]
  // pages/index.tsx -> /
  // pages/about.tsx -> /about

  if (file.startsWith('app/')) {
    const route = file
      .replace(/^app/, '')
      .replace(/\/page\.(tsx|jsx|ts|js)$/, '')
      .replace(/\/layout\.(tsx|jsx|ts|js)$/, '');
    return route || '/';
  }

  if (file.startsWith('pages/')) {
    const route = file
      .replace(/^pages/, '')
      .replace(/\.(tsx|jsx|ts|js)$/, '')
      .replace(/\/index$/, '');
    return route || '/';
  }

  // Component files - associate with root
  return '/';
}

function buildDescription(element: ScannedElement): string {
  const tag = element.tag === 'a' ? 'link' : element.tag;
  const label = element.label;

  switch (element.actionType) {
    case 'click':
      return `Click ${tag}: "${label}"`;
    case 'type':
      return `Type into ${tag}: "${label}"`;
    case 'scroll':
      return `Scroll ${tag}: "${label}"`;
    case 'select':
      return `Select from ${tag}: "${label}"`;
    case 'hover':
      return `Hover over ${tag}: "${label}"`;
  }
}
