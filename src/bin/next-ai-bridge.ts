#!/usr/bin/env node

const args = process.argv.slice(2);
const command = args[0];

async function main() {
  switch (command) {
    case 'generate': {
      const { generate } = await import('../cli/generate.js');
      await generate({
        projectRoot: process.cwd(),
        withDom: args.includes('--with-dom'),
        nextPort: getPortArg('--port'),
      });
      break;
    }

    case 'serve': {
      const { startBridgeServer } = await import('../server/bridge-server.js');
      const port = getPortArg('--port');
      console.log('next-ai-bridge: Starting bridge server...');
      startBridgeServer({ port });
      break;
    }

    default: {
      console.log(`
next-ai-bridge - AI-driven browser automation for Next.js

Usage:
  next-ai-bridge generate [options]   Scan project and generate API routes + openapi.yml
  next-ai-bridge serve [options]      Start the WebSocket bridge server

Generate options:
  --with-dom    Also scan the running browser DOM (requires puppeteer)
  --port <n>    Next.js dev server port (default: 3000)

Serve options:
  --port <n>    Bridge server port (default: 3100)
`);
      break;
    }
  }
}

function getPortArg(flag: string): number | undefined {
  const idx = args.indexOf(flag);
  if (idx === -1 || idx + 1 >= args.length) return undefined;
  const port = parseInt(args[idx + 1], 10);
  return isNaN(port) ? undefined : port;
}

main().catch((err) => {
  console.error('Error:', err);
  process.exit(1);
});
