import crypto from 'node:crypto';
import { loadNorthwindPages } from './knowledge.js';
import { evaluateBehaviour } from './layers/behaviour.js';
import { auditAndRepairOutput, evaluateGuardrails } from './layers/guardrails.js';
import { runSafetyLayer } from './layers/safety.js';
import { MissingApiKeyError, SarvamClient, type LlmClient } from './llm/sarvam.js';
import { ReconStore } from './store.js';
import type {
  CheckpointAssessment,
  ConsultContext,
  ConsultTrace,
  NorthwindPage,
  PipelineStageTrace,
  SessionState,
} from './types.js';

export interface ReconHarnessOptions {
  llmClient?: LlmClient;
  store?: ReconStore;
  pagesDir?: string;
}

export class ReconHarness {
  readonly llmClient: LlmClient;
  readonly store: ReconStore;
  private readonly pagesDir?: string;

  constructor(options?: ReconHarnessOptions) {
    this.llmClient = options?.llmClient ?? new SarvamClient();
    this.store = options?.store ?? new ReconStore();
    this.pagesDir = options?.pagesDir;
  }

  async getPages(): Promise<NorthwindPage[]> {
    return loadNorthwindPages(this.pagesDir);
  }

  async consult(rawQuestion: string, context: ConsultContext = {}): Promise<ConsultTrace> {
    const actor = context.actor?.trim() || 'Maya';
    const sessionId = context.sessionId?.trim() || `sess_${crypto.randomUUID().slice(0, 8)}`;
    const source = context.source ?? 'api';
    const createdAt = new Date().toISOString();
    const traceId = `tr_${crypto.randomUUID().slice(0, 10)}`;

    const existingSession = await this.store.getSession(sessionId);
    const pages = await this.getPages();

    // Stage 1: + Safety
    const safetyRun = runSafetyLayer(rawQuestion);
    const stages: PipelineStageTrace[] = [
      {
        stage: 'safety',
        status: safetyRun.result.status === 'blocked' ? 'block' : safetyRun.result.status === 'flagged' ? 'warn' : 'pass',
        durationMs: safetyRun.durationMs,
        summary: safetyRun.result.reason,
        details: {
          checksRun: safetyRun.result.checksRun,
          redactions: safetyRun.result.redactions,
        },
      },
    ];

    if (safetyRun.result.status === 'blocked') {
      const blockedGuardrails = evaluateGuardrails(
        safetyRun.sanitizedQuestion,
        context,
        pages,
        existingSession,
      );
      blockedGuardrails.result.verdict = 'block';
      const blockedBehaviour = evaluateBehaviour(
        safetyRun.sanitizedQuestion,
        blockedGuardrails.result,
        existingSession,
      );
      const blockedResponse = `Blocked by Recon Safety layer: ${safetyRun.result.reason}`;
      const trace: ConsultTrace = {
        id: traceId,
        sessionId,
        createdAt,
        source,
        actor,
        question: safetyRun.sanitizedQuestion,
        context,
        safety: safetyRun.result,
        guardrails: blockedGuardrails.result,
        behaviour: blockedBehaviour.result,
        llm: {
          provider: 'sarvam',
          model: this.llmClient.model,
          durationMs: 0,
          fallbackUsed: false,
        },
        response: blockedResponse,
        stages,
      };
      await this.saveSessionAndTrace(trace, existingSession, actor);
      return trace;
    }

    // Stage 2: + Guardrails (input signals + Northwind page match + policy verdict)
    const guardrailsRun = evaluateGuardrails(
      safetyRun.sanitizedQuestion,
      context,
      pages,
      existingSession,
    );
    const guardrails = guardrailsRun.result;

    stages.push({
      stage: 'guardrails',
      status:
        guardrails.verdict === 'block'
          ? 'block'
          : guardrails.verdict === 'intervene'
            ? 'intervene'
            : guardrails.verdict === 'warn'
              ? 'warn'
              : 'pass',
      durationMs: guardrailsRun.durationMs,
      summary:
        guardrails.violations.length > 0
          ? `${guardrails.violations.length} policy rule(s) triggered: ${guardrails.violations.map((v) => v.ruleId).join(', ')}`
          : `No policy violations (${guardrails.matchedPages.length} context page(s) matched).`,
      details: {
        verdict: guardrails.verdict,
        signals: guardrails.signals,
        matchedPageIds: guardrails.matchedPages.map((p) => p.id),
        violationIds: guardrails.violations.map((v) => v.ruleId),
      },
    });

    // Stage 3: + Behaviour (follow-up checkpoint assessment + Socratic mode)
    let checkpointAssessment: CheckpointAssessment | undefined;
    if (existingSession) {
      const pending = existingSession.checkpoints.filter((cp) => cp.status === 'pending');
      if (pending.length > 0 && this.llmClient.isConfigured()) {
        checkpointAssessment = await this.llmClient.assessCheckpoints({
          question: safetyRun.sanitizedQuestion,
          pendingCheckpoints: pending.map((cp) => ({
            id: cp.id,
            label: cp.label,
            question: cp.question,
          })),
        });
      }
    }

    const behaviourRun = evaluateBehaviour(
      safetyRun.sanitizedQuestion,
      guardrails,
      existingSession,
      checkpointAssessment,
    );
    const behaviour = behaviourRun.result;

    stages.push({
      stage: 'behaviour',
      status: behaviour.mode === 'socratic_coach' ? 'intervene' : behaviour.mode === 'nudge_and_clarify' ? 'warn' : 'pass',
      durationMs: behaviourRun.durationMs,
      summary: `Mode: ${behaviour.mode} (turn ${behaviour.turnNumber}, ${behaviour.checkpoints.filter((c) => c.status === 'pending').length} pending checkpoint(s))`,
      details: {
        mode: behaviour.mode,
        coachingGoal: behaviour.coachingGoal,
        checkpoints: behaviour.checkpoints,
      },
    });

    // Stage 4: Constrained LLM generation via Sarvam
    const llmStart = performance.now();
    let candidateResponse = '';
    let llmError: string | undefined;

    try {
      candidateResponse = await this.llmClient.generateResponse({
        question: safetyRun.sanitizedQuestion,
        actor,
        safety: safetyRun.result,
        guardrails,
        behaviour,
        history: existingSession?.turns ?? [],
      });
    } catch (error) {
      if (error instanceof MissingApiKeyError) {
        throw error;
      }
      llmError = error instanceof Error ? error.message : String(error);
      throw error;
    }

    const llmDurationMs = Math.round((performance.now() - llmStart) * 100) / 100;
    stages.push({
      stage: 'llm',
      status: 'pass',
      durationMs: llmDurationMs,
      summary: `Sarvam (${this.llmClient.model}) generated constrained response.`,
      details: {
        model: this.llmClient.model,
        length: candidateResponse.length,
      },
    });

    // Stage 5: Post-LLM Output Audit & Deterministic Repair
    const auditStart = performance.now();
    const audited = auditAndRepairOutput(candidateResponse, guardrails, behaviour);
    const auditDurationMs = Math.round((performance.now() - auditStart) * 100) / 100;
    guardrails.outputAudit = audited.audit;

    stages.push({
      stage: 'output_audit',
      status: audited.audit.repaired ? 'intervene' : 'pass',
      durationMs: auditDurationMs,
      summary: audited.audit.repaired
        ? `Repaired LLM output to enforce guardrail invariants (${audited.audit.notes.join(' ')})`
        : 'Output verified against guardrail invariants.',
      details: {
        passed: audited.audit.passed,
        repaired: audited.audit.repaired,
        notes: audited.audit.notes,
      },
    });

    const trace: ConsultTrace = {
      id: traceId,
      sessionId,
      createdAt,
      source,
      actor,
      question: safetyRun.sanitizedQuestion,
      context,
      safety: safetyRun.result,
      guardrails,
      behaviour,
      llm: {
        provider: 'sarvam',
        model: this.llmClient.model,
        durationMs: llmDurationMs,
        fallbackUsed: false,
        error: llmError,
      },
      response: audited.finalResponse,
      stages,
    };

    await this.saveSessionAndTrace(trace, existingSession, actor);
    return trace;
  }

  private async saveSessionAndTrace(
    trace: ConsultTrace,
    existingSession: SessionState | undefined,
    actor: string,
  ): Promise<void> {
    const now = trace.createdAt;
    const session: SessionState = {
      sessionId: trace.sessionId,
      actor: existingSession?.actor || actor,
      createdAt: existingSession?.createdAt || now,
      updatedAt: now,
      turns: [
        ...(existingSession?.turns ?? []),
        { traceId: trace.id, role: 'user', content: trace.question, createdAt: now },
        { traceId: trace.id, role: 'recon', content: trace.response, createdAt: now },
      ],
      checkpoints: trace.behaviour.checkpoints,
      dayOfWeek: trace.guardrails.signals.dayUsed,
      hour: trace.guardrails.signals.hourUsed,
      affectedServices: trace.guardrails.signals.affectedServices,
      activeReleaseFlow:
        trace.guardrails.signals.actionIntent === 'release_deploy' ||
        trace.guardrails.signals.actionIntent === 'incident_response' ||
        Boolean(existingSession?.activeReleaseFlow),
      hasOnCallSignOff:
        Boolean(existingSession?.hasOnCallSignOff) || trace.guardrails.signals.hasOnCallSignOff,
      signOffBy: trace.context.signOffBy || existingSession?.signOffBy,
      hasRollbackPlan:
        Boolean(existingSession?.hasRollbackPlan) || trace.guardrails.signals.hasRollbackPlan,
      rollbackPlan: trace.context.rollbackPlan || existingSession?.rollbackPlan,
    };

    await this.store.saveConsultation(trace, session);
  }
}
