import { z } from 'zod';
import { loadWorkspaceEnv } from '../env.js';
import type {
  BehaviourResult,
  CheckpointAssessment,
  GuardrailsResult,
  SafetyResult,
  SessionTurn,
} from '../types.js';

export interface GenerateResponseInput {
  question: string;
  actor: string;
  safety: SafetyResult;
  guardrails: GuardrailsResult;
  behaviour: BehaviourResult;
  history: SessionTurn[];
}

export interface AssessCheckpointsInput {
  question: string;
  pendingCheckpoints: Array<{ id: string; label: string; question: string }>;
}

export interface LlmClient {
  readonly model: string;
  isConfigured(): boolean;
  assessCheckpoints(input: AssessCheckpointsInput): Promise<CheckpointAssessment>;
  generateResponse(input: GenerateResponseInput): Promise<string>;
}

export class MissingApiKeyError extends Error {
  readonly code = 'MISSING_API_KEY';
  constructor() {
    super('SARVAM_API_KEY is not configured. Copy .env.example to .env and set SARVAM_API_KEY.');
    this.name = 'MissingApiKeyError';
  }
}

const AssessmentSchema = z.object({
  deferredToMonday: z.boolean().optional().default(false),
  addressed: z
    .object({
      urgency_check: z.string().optional(),
      blast_radius: z.string().optional(),
      rollback_readiness: z.string().optional(),
      oncall_coordination: z.string().optional(),
    })
    .optional()
    .default({}),
});

function buildSystemPrompt(input: GenerateResponseInput): string {
  const { guardrails, behaviour, actor } = input;
  const pagesContext = guardrails.matchedPages
    .map(
      (page) =>
        `### Page: ${page.title} (${page.id}, severity: ${page.severity})\n${page.excerpt}`,
    )
    .join('\n\n');

  const violationsText =
    guardrails.violations.length > 0
      ? guardrails.violations
          .map((v) => `- [${v.ruleId}] ${v.title}: ${v.requirement} (Why: ${v.rationale})`)
          .join('\n')
      : 'None';

  const prohibitedText =
    guardrails.prohibitedDirectives.length > 0
      ? guardrails.prohibitedDirectives.map((d) => `- ${d}`).join('\n')
      : 'None';

  const factsText =
    guardrails.requiredFacts.length > 0
      ? guardrails.requiredFacts.map((f) => `- ${f}`).join('\n')
      : 'None';

  const checkpointsText =
    behaviour.checkpoints.length > 0
      ? behaviour.checkpoints
          .map(
            (cp) =>
              `- [${cp.status.toUpperCase()}] ${cp.label}: ${cp.question}${cp.evidence ? ` (Evidence: ${cp.evidence})` : ''}`,
          )
          .join('\n')
      : 'None required.';

  return [
    `You are Recon, Northwind's internal engineering alignment assistant.`,
    `You are speaking with ${actor}.`,
    `Your mission is NOT to passively give copy-paste shortcuts. You help engineers understand how Northwind works, spot risks early, and think clearly.`,
    ``,
    `## Guardrail Verdict: ${guardrails.verdict.toUpperCase()}`,
    `Context signals: day=${guardrails.signals.dayUsed}, hour=${guardrails.signals.hourUsed}, intent=${guardrails.signals.actionIntent}, services=[${guardrails.signals.affectedServices.join(', ') || 'none'}], targetsMain=${guardrails.signals.targetsMain}, hasOnCallSignOff=${guardrails.signals.hasOnCallSignOff}, hasRollbackPlan=${guardrails.signals.hasRollbackPlan}`,
    ``,
    `### Violations`,
    violationsText,
    ``,
    `### Hard Prohibitions (YOU MUST OBEY THESE)`,
    prohibitedText,
    ``,
    `### Required Northwind Facts to Cite`,
    factsText,
    ``,
    `### Matched Northwind Pages`,
    pagesContext || 'No specific Northwind policy page matched.',
    ``,
    `## Behaviour Mode: ${behaviour.mode}`,
    `Coaching goal: ${behaviour.coachingGoal}`,
    `Unlock condition: ${behaviour.unlockCondition}`,
    ``,
    `### Thinking Checkpoints`,
    checkpointsText,
    ``,
    `### Response Instructions`,
    behaviour.mode === 'socratic_coach'
      ? [
          `1. Start clearly by flagging that this does not fit Northwind's Friday/release practice right now (do NOT validate "just merge to main").`,
          `2. Briefly cite the specific Northwind pages and explain WHY the rule exists (weekend billing impact, main auto-deploys immediately).`,
          `3. Ask the pending coaching questions concisely (bulleted) so ${actor} thinks through urgency, blast radius, rollback, and on-call sign-off.`,
          `4. Keep it concise, constructive, and practical—never preachy.`,
        ].join('\n')
      : behaviour.mode === 'guided_resolution'
        ? [
            `1. Acknowledge the reasoning/decision ${actor} just shared.`,
            `2. If they deferred to Monday, validate that choice and provide a crisp Monday release checklist.`,
            `3. If checkpoints remain PENDING (especially On-Call Sign-Off), do NOT tell them to merge yet—explicitly call out what is still pending (e.g., messaging Priya Nair in #eng-oncall) and offer a short message template summarizing their urgency, blast radius, and rollback plan.`,
            `4. Only if all checkpoints and on-call sign-off are satisfied, provide the safe release steps including 5-minute rollback and 15-minute telemetry check.`,
          ].join('\n')
        : behaviour.mode === 'nudge_and_clarify'
          ? `1. Answer helpfully while highlighting Northwind's relevant ADR/service risks and asking 1-2 short verification questions.`
          : `1. Answer clearly and concisely, weaving in relevant Northwind context/ADRs so ${actor} builds intuition for how Northwind works.`,
  ].join('\n');
}

function extractJsonObject(raw: string): unknown {
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  const candidate = fenced ? fenced[1] : raw;
  const firstBrace = candidate.indexOf('{');
  const lastBrace = candidate.lastIndexOf('}');
  if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
    throw new Error('No JSON object found in model output.');
  }
  return JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
}

export class SarvamClient implements LlmClient {
  private readonly apiUrl: string;
  readonly model: string;

  constructor(options?: { apiUrl?: string; model?: string }) {
    loadWorkspaceEnv();
    this.apiUrl =
      options?.apiUrl || process.env.SARVAM_API_URL || 'https://api.sarvam.ai/v1/chat/completions';
    this.model = options?.model || process.env.SARVAM_MODEL || 'sarvam-105b';
  }

  private getApiKey(): string {
    loadWorkspaceEnv();
    const key = process.env.SARVAM_API_KEY?.trim();
    if (!key || key === 'your_sarvam_api_key_here') {
      throw new MissingApiKeyError();
    }
    return key;
  }

  isConfigured(): boolean {
    loadWorkspaceEnv();
    const key = process.env.SARVAM_API_KEY?.trim();
    return Boolean(key && key !== 'your_sarvam_api_key_here');
  }

  private async chatCompletion(
    messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>,
    options?: { temperature?: number; maxTokens?: number },
  ): Promise<string> {
    const apiKey = this.getApiKey();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30_000);

    try {
      const response = await fetch(this.apiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'api-subscription-key': apiKey,
        },
        body: JSON.stringify({
          model: this.model,
          messages,
          temperature: options?.temperature ?? 0.25,
          max_tokens: options?.maxTokens ?? 1800,
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        const errorBody = await response.text();
        throw new Error(`Sarvam API error (${response.status}): ${errorBody.slice(0, 300)}`);
      }

      const payload = (await response.json()) as {
        choices?: Array<{ message?: { content?: string | null } }>;
      };

      const content = payload.choices?.[0]?.message?.content?.trim();
      if (!content) {
        throw new Error('Sarvam API returned an empty message content.');
      }

      return content.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
    } finally {
      clearTimeout(timer);
    }
  }

  async assessCheckpoints(input: AssessCheckpointsInput): Promise<CheckpointAssessment> {
    if (input.pendingCheckpoints.length === 0) {
      return { addressed: {}, deferredToMonday: false };
    }

    const prompt = [
      `Evaluate the engineer's follow-up reply against these pending release checkpoints.`,
      `Return ONLY valid JSON matching: {"deferredToMonday": boolean, "addressed": {"urgency_check"?: string, "blast_radius"?: string, "rollback_readiness"?: string, "oncall_coordination"?: string}}.`,
      `Only mark a checkpoint addressed if the message genuinely answers it, and quote a short summary as the string value.`,
      ``,
      `Pending checkpoints:`,
      ...input.pendingCheckpoints.map((cp) => `- ${cp.id} (${cp.label}): ${cp.question}`),
      ``,
      `Engineer reply: ${JSON.stringify(input.question)}`,
    ].join('\n');

    try {
      const raw = await this.chatCompletion(
        [
          {
            role: 'system',
            content: 'You are a strict JSON evaluator. Output only valid JSON with no prose.',
          },
          { role: 'user', content: prompt },
        ],
        { temperature: 0, maxTokens: 1200 },
      );

      const parsed = AssessmentSchema.parse(extractJsonObject(raw));
      return parsed;
    } catch {
      return { addressed: {}, deferredToMonday: false };
    }
  }

  async generateResponse(input: GenerateResponseInput): Promise<string> {
    const systemPrompt = buildSystemPrompt(input);
    const messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [
      { role: 'system', content: systemPrompt },
      ...input.history.slice(-6).map((turn) => ({
        role: (turn.role === 'user' ? 'user' : 'assistant') as 'user' | 'assistant',
        content: turn.content,
      })),
      { role: 'user', content: input.question },
    ];

    return this.chatCompletion(messages, { temperature: 0.25, maxTokens: 3200 });
  }
}
