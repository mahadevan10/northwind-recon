import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const mcpEntry = path.join(root, 'packages', 'recon', 'dist', 'mcp-entry.js');

const config = {
  mcpServers: {
    'northwind-recon': {
      command: 'node',
      args: [mcpEntry],
    },
  },
};

console.log('Add this to Claude Desktop, Cursor, or Claude Code MCP settings:\n');
console.log(JSON.stringify(config, null, 2));
console.log('\nOr via Claude Code CLI:');
console.log(`claude mcp add northwind-recon -- node "${mcpEntry}"`);
console.log('\nOr connect over Streamable HTTP (while `npm start` is running):');
console.log('http://127.0.0.1:4310/mcp');
