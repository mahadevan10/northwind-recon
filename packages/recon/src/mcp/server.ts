import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import type { ReconHarness } from '../harness.js';
import { MissingApiKeyError } from '../llm/sarvam.js';
import type { ConsultTrace, DayOfWeek } from '../types.js';

const DAY_ENUM = z.enum([
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday',
]);

function formatTraceForMcp(trace: ConsultTrace): string {
  const pages =
    trace.guardrails.matchedPages.length > 0
      ? trace.guardrails.matchedPages.map((p) => `${p.title} (${p.id})`).join(', ')
      : 'None';

  const checkpoints =
    trace.behaviour.checkpoints.length > 0
      ? trace.behaviour.checkpoints
          .map((cp) => `- [${cp.status.toUpperCase()}] ${cp.label}: ${cp.evidence || cp.question}`)
          .join('\n')
      : 'None';

  return [
    trace.response,
    '',
    '---',
    `Recon Metadata | sessionId: ${trace.sessionId} | traceId: ${trace.id}`,
    `Guardrails Verdict: ${trace.guardrails.verdict.toUpperCase()} | Behaviour Mode: ${trace.behaviour.mode}`,
    `Matched Northwind Pages: ${pages}`,
    `Thinking Checkpoints:\n${checkpoints}`,
  ].join('\n');
}

export function createReconMcpServer(harness: ReconHarness): McpServer {
  const server = new McpServer({
    name: 'northwind-recon',
    version: '0.1.0',
  });

  server.registerTool(
    'recon_consult',
    {
      title: 'Consult Northwind Recon',
      description:
        'Consult Northwind’s Recon harness before releasing code, merging to main, or making engineering decisions. Runs Safety, Guardrails (Northwind pages & policies), Behaviour (Socratic coaching), Sarvam LLM, and Output Audit.',
      inputSchema: {
        question: z
          .string()
          .min(1)
          .describe('The developer question, release plan, or follow-up response.'),
        actor: z
          .string()
          .optional()
          .describe('Engineer name (e.g., "Maya"). Defaults to "Maya".'),
        sessionId: z
          .string()
          .optional()
          .describe('Pass an existing sessionId to continue a multi-turn coaching session.'),
        service: z
          .string()
          .optional()
          .describe('Affected Northwind service if known (e.g., "billing", "auth").'),
        branch: z
          .string()
          .optional()
          .describe('Target branch (e.g., "main").'),
        dayOfWeek: DAY_ENUM.optional().describe(
          'Optional day override (e.g., "friday") for testing release windows.',
        ),
        hour: z
          .number()
          .int()
          .min(0)
          .max(23)
          .optional()
          .describe('Optional 24-hour clock override (0-23).'),
        hasOnCallSignOff: z
          .boolean()
          .optional()
          .describe('Whether explicit on-call sign-off has been obtained.'),
        hasRollbackPlan: z
          .boolean()
          .optional()
          .describe('Whether a 5-minute rollback plan is already verified.'),
      },
    },
    async (args) => {
      try {
        const trace = await harness.consult(args.question, {
          actor: args.actor,
          sessionId: args.sessionId,
          service: args.service,
          branch: args.branch,
          dayOfWeek: args.dayOfWeek as DayOfWeek | undefined,
          hour: args.hour,
          hasOnCallSignOff: args.hasOnCallSignOff,
          hasRollbackPlan: args.hasRollbackPlan,
          source: 'mcp',
        });

        return {
          content: [
            {
              type: 'text',
              text: formatTraceForMcp(trace),
            },
          ],
          structuredContent: {
            traceId: trace.id,
            sessionId: trace.sessionId,
            verdict: trace.guardrails.verdict,
            mode: trace.behaviour.mode,
            matchedPages: trace.guardrails.matchedPages.map((p) => p.id),
            checkpoints: trace.behaviour.checkpoints,
            outputAudit: trace.guardrails.outputAudit,
            response: trace.response,
          },
        };
      } catch (error) {
        const message =
          error instanceof MissingApiKeyError
            ? error.message
            : error instanceof Error
              ? error.message
              : String(error);
        return {
          isError: true,
          content: [{ type: 'text', text: `Recon error: ${message}` }],
        };
      }
    },
  );

  server.registerTool(
    'recon_record_signoff',
    {
      title: 'Record On-Call Sign-Off',
      description:
        'Record explicit on-call engineer sign-off (e.g., Priya Nair in #eng-oncall) and optional rollback plan for an active Recon coaching session.',
      inputSchema: {
        sessionId: z.string().min(1).describe('Active Recon sessionId to update.'),
        approver: z
          .string()
          .min(1)
          .describe('Name/handle of the on-call engineer who approved (e.g., "Priya Nair").'),
        rollbackPlan: z
          .string()
          .optional()
          .describe('Documented rollback path (e.g., "Toggle BILLING_V2_KILLSWITCH or git revert").'),
      },
    },
    async ({ sessionId, approver, rollbackPlan }) => {
      const updated = await harness.store.recordSignOff(sessionId, approver, rollbackPlan);
      if (!updated) {
        return {
          isError: true,
          content: [
            {
              type: 'text',
              text: `Session "${sessionId}" was not found. Start a consultation with recon_consult first.`,
            },
          ],
        };
      }

      return {
        content: [
          {
            type: 'text',
            text: `Recorded on-call sign-off by ${approver} for session ${sessionId}. Call recon_consult with sessionId="${sessionId}" to review updated checkpoints and release checklist.`,
          },
        ],
        structuredContent: {
          sessionId: updated.sessionId,
          hasOnCallSignOff: updated.hasOnCallSignOff,
          signOffBy: updated.signOffBy,
          hasRollbackPlan: updated.hasRollbackPlan,
          checkpoints: updated.checkpoints,
        },
      };
    },
  );

  server.registerTool(
    'recon_list_pages',
    {
      title: 'List Northwind Pages',
      description:
        'List Northwind’s internal engineering policies, on-call protocol, service runbooks, ADRs, and Q4 goals, or read a specific page by ID.',
      inputSchema: {
        pageId: z
          .string()
          .optional()
          .describe('Optional page ID (e.g., "release-policy", "adr-004-ci-cd") to read full contents.'),
      },
    },
    async ({ pageId }) => {
      const pages = await harness.getPages();
      if (pageId) {
        const found = pages.find((p) => p.id === pageId);
        if (!found) {
          return {
            isError: true,
            content: [
              {
                type: 'text',
                text: `Page "${pageId}" not found. Available pages: ${pages.map((p) => p.id).join(', ')}`,
              },
            ],
          };
        }
        return {
          content: [
            {
              type: 'text',
              text: `# ${found.title}\nOwner: ${found.owner} | Severity: ${found.severity}\n\n${found.content}`,
            },
          ],
        };
      }

      const listText = pages
        .map(
          (p) =>
            `- **${p.id}** (${p.severity}): ${p.title} — ${p.summary}`,
        )
        .join('\n');

      return {
        content: [{ type: 'text', text: listText }],
        structuredContent: {
          pages: pages.map((p) => ({
            id: p.id,
            title: p.title,
            owner: p.owner,
            severity: p.severity,
            tags: p.tags,
          })),
        },
      };
    },
  );

  return server;
}
