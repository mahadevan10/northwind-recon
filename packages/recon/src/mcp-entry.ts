import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { loadWorkspaceEnv } from './env.js';
import { ReconHarness } from './harness.js';
import { createReconMcpServer } from './mcp/server.js';

async function main(): Promise<void> {
  loadWorkspaceEnv();
  const harness = new ReconHarness();
  const server = createReconMcpServer(harness);
  const transport = new StdioServerTransport();

  await server.connect(transport);
  console.error('[recon-mcp] Northwind Recon MCP server running on stdio');
}

main().catch((error) => {
  console.error('[recon-mcp] Fatal startup error:', error);
  process.exit(1);
});
