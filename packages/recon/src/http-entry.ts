import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { z } from 'zod';
import { getRepoRoot, loadWorkspaceEnv } from './env.js';
import { ReconHarness } from './harness.js';
import { MissingApiKeyError } from './llm/sarvam.js';
import { createReconMcpServer } from './mcp/server.js';
import type { DayOfWeek } from './types.js';

const ConsultBodySchema = z.object({
  question: z.string().min(1),
  actor: z.string().optional(),
  sessionId: z.string().optional(),
  service: z.string().optional(),
  branch: z.string().optional(),
  dayOfWeek: z
    .enum([
      'monday',
      'tuesday',
      'wednesday',
      'thursday',
      'friday',
      'saturday',
      'sunday',
    ])
    .optional(),
  hour: z.number().int().min(0).max(23).optional(),
  hasOnCallSignOff: z.boolean().optional(),
  hasRollbackPlan: z.boolean().optional(),
});

const SignOffBodySchema = z.object({
  approver: z.string().min(1),
  rollbackPlan: z.string().optional(),
});

function setCorsHeaders(res: http.ServerResponse): void {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, mcp-session-id, Last-Event-ID',
  );
}

function sendJson(res: http.ServerResponse, status: number, payload: unknown): void {
  setCorsHeaders(res);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(payload));
}

async function readJsonBody(req: http.IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const text = Buffer.concat(chunks).toString('utf8').trim();
  if (!text) return {};
  return JSON.parse(text);
}

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

async function tryServeStaticUi(
  pathname: string,
  res: http.ServerResponse,
): Promise<boolean> {
  const distDir = path.join(getRepoRoot(), 'apps', 'web', 'dist');
  const cleanPath = pathname === '/' ? '/index.html' : pathname;
  const candidate = path.resolve(distDir, `.${cleanPath}`);
  if (!candidate.startsWith(distDir)) return false;

  try {
    const stat = await fs.stat(candidate);
    if (stat.isFile()) {
      const ext = path.extname(candidate);
      const data = await fs.readFile(candidate);
      res.writeHead(200, {
        'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      });
      res.end(data);
      return true;
    }
  } catch {
    // Fall back to index.html for SPA routes if built
  }

  if (!pathname.startsWith('/api') && pathname !== '/mcp') {
    try {
      const indexData = await fs.readFile(path.join(distDir, 'index.html'));
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(indexData);
      return true;
    } catch {
      return false;
    }
  }

  return false;
}

export function createReconHttpServer(harness: ReconHarness): http.Server {
  return http.createServer(async (req, res) => {
    setCorsHeaders(res);

    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const { pathname } = url;

    try {
      if (pathname === '/mcp') {
        const parsedBody =
          req.method === 'POST' ? await readJsonBody(req) : undefined;
        const mcpServer = createReconMcpServer(harness);
        const transport = new StreamableHTTPServerTransport({
          sessionIdGenerator: undefined,
        });
        res.on('close', () => {
          void transport.close();
          void mcpServer.close();
        });
        await mcpServer.connect(transport);
        await transport.handleRequest(req, res, parsedBody);
        return;
      }

      if (req.method === 'GET' && pathname === '/api/health') {
        const [pages, traces] = await Promise.all([
          harness.getPages(),
          harness.store.listTraces(),
        ]);
        sendJson(res, 200, {
          ok: true,
          llmConfigured: harness.llmClient.isConfigured(),
          model: harness.llmClient.model,
          pageCount: pages.length,
          traceCount: traces.length,
        });
        return;
      }

      if (req.method === 'GET' && pathname === '/api/pages') {
        const pages = await harness.getPages();
        sendJson(res, 200, { pages });
        return;
      }

      if (req.method === 'GET' && pathname === '/api/traces') {
        const [traces, sessions] = await Promise.all([
          harness.store.listTraces(),
          harness.store.listSessions(),
        ]);
        sendJson(res, 200, { traces, sessions });
        return;
      }

      if (req.method === 'POST' && pathname === '/api/consult') {
        const raw = await readJsonBody(req);
        const parsed = ConsultBodySchema.parse(raw);
        const trace = await harness.consult(parsed.question, {
          actor: parsed.actor,
          sessionId: parsed.sessionId,
          service: parsed.service,
          branch: parsed.branch,
          dayOfWeek: parsed.dayOfWeek as DayOfWeek | undefined,
          hour: parsed.hour,
          hasOnCallSignOff: parsed.hasOnCallSignOff,
          hasRollbackPlan: parsed.hasRollbackPlan,
          source: 'ui',
        });
        sendJson(res, 200, { trace });
        return;
      }

      const signoffMatch = pathname.match(/^\/api\/sessions\/([^/]+)\/signoff$/);
      if (req.method === 'POST' && signoffMatch) {
        const sessionId = decodeURIComponent(signoffMatch[1]);
        const parsed = SignOffBodySchema.parse(await readJsonBody(req));
        const session = await harness.store.recordSignOff(
          sessionId,
          parsed.approver,
          parsed.rollbackPlan,
        );
        if (!session) {
          sendJson(res, 404, { error: `Session "${sessionId}" not found.` });
          return;
        }
        sendJson(res, 200, { session });
        return;
      }

      if (req.method === 'POST' && pathname === '/api/traces/clear') {
        await harness.store.clear();
        sendJson(res, 200, { cleared: true });
        return;
      }

      if (req.method === 'GET' && (await tryServeStaticUi(pathname, res))) {
        return;
      }

      sendJson(res, 404, { error: 'Not found' });
    } catch (error) {
      if (error instanceof MissingApiKeyError) {
        sendJson(res, 400, { error: error.message, code: error.code });
        return;
      }
      if (error instanceof z.ZodError) {
        sendJson(res, 400, { error: 'Invalid request payload', issues: error.issues });
        return;
      }
      sendJson(res, 500, {
        error: error instanceof Error ? error.message : 'Internal server error',
      });
    }
  });
}

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(import.meta.filename);

if (isMain) {
  loadWorkspaceEnv();
  const port = Number(process.env.RECON_PORT || 4310);
  const harness = new ReconHarness();
  const server = createReconHttpServer(harness);
  server.listen(port, '127.0.0.1', () => {
    console.log(`[recon-http] API & Streamable MCP listening on http://127.0.0.1:${port}`);
  });
}
