import { resolve, join } from 'node:path';
import { writeFileSync, mkdirSync } from 'node:fs';
import { scanProject } from './ast-scanner.js';
import { generateRoutes } from './route-generator.js';
import { generateOpenApiSpec } from './openapi-generator.js';
import type { ScanResult } from '../shared/types.js';

export interface GenerateOptions {
  projectRoot?: string;
  withDom?: boolean;
  outputDir?: string;
  nextPort?: number;
}

export async function generate(options: GenerateOptions = {}): Promise<void> {
  const projectRoot = resolve(options.projectRoot || process.cwd());
  const outputDir = options.outputDir || 'app/api/ai-bridge';
  const nextPort = options.nextPort || 3000;

  console.log('next-ai-bridge: Scanning project...');
  console.log(`  Project root: ${projectRoot}`);

  // Step 1: AST scan
  console.log('\n  [1/3] AST scanning source files...');
  let scanResult = await scanProject({ projectRoot });
  console.log(`        Found ${scanResult.actions.length} actions in ${scanResult.pages.length} pages`);

  for (const page of scanResult.pages) {
    if (page.actionCount > 0) {
      console.log(`        ${page.route} (${page.sourceFile}): ${page.actionCount} actions`);
    }
  }

  // Step 2: Optional DOM scan
  if (options.withDom) {
    console.log('\n  [1.5/3] DOM scanning browser...');
    try {
      const { scanDom } = await import('./dom-scanner.js');
      const domResult = await scanDom({
        baseUrl: `http://localhost:${nextPort}`,
        routes: scanResult.pages.map((p) => p.route),
      });

      // Merge: add DOM-discovered actions that don't exist in AST results
      const existingIds = new Set(scanResult.actions.map((a) => a.id));
      const newActions = domResult.actions.filter((a) => !existingIds.has(a.id));

      if (newActions.length > 0) {
        console.log(`        Found ${newActions.length} additional actions from DOM`);
        scanResult = {
          ...scanResult,
          actions: [...scanResult.actions, ...newActions],
        };
      } else {
        console.log('        No additional actions found');
      }
    } catch (err) {
      console.warn(`        DOM scan failed: ${err}`);
      console.warn('        Continuing with AST results only');
    }
  }

  // Step 3: Generate code
  console.log('\n  [2/3] Generating Next.js API routes...');
  const generatedFiles = generateRoutes({ projectRoot, scanResult, outputDir });
  console.log(`        Generated ${generatedFiles.length} route files`);

  // Step 4: Generate OpenAPI spec
  console.log('\n  [3/3] Generating OpenAPI specification...');
  const spec = generateOpenApiSpec({
    scanResult,
    serverUrl: `http://localhost:${nextPort}`,
  });

  const publicDir = join(projectRoot, 'public');
  mkdirSync(publicDir, { recursive: true });
  const specPath = join(publicDir, 'openapi.yml');
  writeFileSync(specPath, spec, 'utf-8');
  console.log(`        Written to ${specPath}`);

  // Summary
  console.log('\n  Done! Generated files:');
  console.log(`    - ${generatedFiles.length} API route files in ${outputDir}/`);
  console.log(`    - public/openapi.yml`);
  console.log('\n  Next steps:');
  console.log('    1. Add <AiBridgeProvider> to your app/layout.tsx');
  console.log('    2. Start the bridge: npx next-ai-bridge serve');
  console.log('    3. Start Next.js: npm run dev');
  console.log(`    4. AI can now use http://localhost:${nextPort}/api/ai-bridge/spec to discover actions`);
}
