import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createPlantUmlServer } from './server.js';
import { closeRenderer } from './render.js';

const server = createPlantUmlServer();
await server.connect(new StdioServerTransport());
process.stdin.once('end', async () => {
  await server.close();
  await closeRenderer();
});
