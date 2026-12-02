import type {
  BehaviourMode,
  BehaviourResult,
  CheckpointAssessment,
  CheckpointId,
  GuardrailsResult,
  SessionState,
  ThinkingCheckpoint,
} from '../types.js';

function buildInitialCheckpoints(guardrails: GuardrailsResult): ThinkingCheckpoint[] {
  const touchesBilling = guardrails.signals.affectedServices.includes('billing');
  const isRiskWindow =
    guardrails.signals.isFridayWindow || guardrails.signals.isWeekendWindow;

  const checkpoints: ThinkingCheckpoint[] = [
    {
      id: 'urgency_check',
      label: 'Urgency vs. Monday',
      question:
        'Does this fix genuinely need to go out before the weekend, or can it safely wait until Monday morning?',
      status: isRiskWindow ? 'pending' : 'not_required',
    },
    {
      id: 'blast_radius',
      label: 'Blast Radius',
      question: touchesBilling
        ? 'What breaks in checkout, Stripe webhooks, or renewals if this billing change regresses?'
        : 'What is the worst-case customer impact if this change regresses right after auto-deploy?',
      status: 'pending',
    },
    {
      id: 'rollback_readiness',
      label: '5-Minute Rollback Plan',
      question: touchesBilling
        ? 'How will you roll back within 5 minutes if error rates spike (e.g., revert PR or toggle BILLING_V2_KILLSWITCH)?'
        : 'What is your exact rollback command or kill switch if error rates spike after merge?',
      status: guardrails.signals.hasRollbackPlan ? 'addressed' : 'pending',
      evidence: guardrails.signals.hasRollbackPlan
        ? 'Rollback plan confirmed in context.'
        : undefined,
    },
    {
      id: 'oncall_coordination',
      label: 'On-Call Sign-Off',
      question:
        'Have you shared the PR, blast radius, and rollback steps with Priya Nair in #eng-oncall and received explicit sign-off?',
      status: !isRiskWindow
        ? 'not_required'
        : guardrails.signals.hasOnCallSignOff
          ? 'addressed'
          : 'pending',
      evidence: guardrails.signals.hasOnCallSignOff
        ? 'Explicit on-call sign-off recorded.'
        : undefined,
    },
  ];

  return checkpoints;
}

function applyDeterministicAssessment(
  question: string,
  checkpoints: ThinkingCheckpoint[],
  guardrails: GuardrailsResult,
): { checkpoints: ThinkingCheckpoint[]; deferredToMonday: boolean } {
  const lower = question.toLowerCase();
  const deferredToMonday =
    /\b(wait (till|until) monday|hold (off )?(till|until) monday|ship on monday|monday morning instead)\b/i.test(
      lower,
    );

  const updated = checkpoints.map((cp) => {
    if (cp.status !== 'pending') return cp;

    if (cp.id === 'urgency_check') {
      if (
        deferredToMonday ||
        /\b(double[- ]charge|active outage|blocking checkout|hurting customers|cannot wait|urgent|sev1|incident)\b/i.test(
          lower,
        )
      ) {
        return {
          ...cp,
          status: 'addressed' as const,
          evidence: deferredToMonday
            ? 'Decided to wait until Monday morning.'
            : 'Explained customer urgency requiring pre-weekend fix.',
        };
      }
    }

    if (cp.id === 'blast_radius') {
      if (
        /\b(blast radius|affect(s|ing)?|checkout|webhook|double[- ]charge|retries|only impacts|isolated|customers)\b/i.test(
          lower,
        ) &&
        question.trim().length > 35
      ) {
        return {
          ...cp,
          status: 'addressed' as const,
          evidence: 'Described concrete failure surface and customer impact.',
        };
      }
    }

    if (cp.id === 'rollback_readiness' && guardrails.signals.hasRollbackPlan) {
      return {
        ...cp,
        status: 'addressed' as const,
        evidence: 'Provided rollback or feature-flag kill-switch plan.',
      };
    }

    if (cp.id === 'oncall_coordination' && guardrails.signals.hasOnCallSignOff) {
      return {
        ...cp,
        status: 'addressed' as const,
        evidence: 'Confirmed explicit on-call sign-off.',
      };
    }

    return cp;
  });

  return { checkpoints: updated, deferredToMonday };
}

function mergeLlmAssessment(
  checkpoints: ThinkingCheckpoint[],
  assessment: CheckpointAssessment | undefined,
  guardrails: GuardrailsResult,
): ThinkingCheckpoint[] {
  if (!assessment) return checkpoints;

  return checkpoints.map((cp) => {
    if (cp.status !== 'pending') return cp;
    const summary = assessment.addressed[cp.id as CheckpointId];
    if (!summary) return cp;

    // Never allow LLM classification alone to mark on-call sign-off as satisfied
    if (cp.id === 'oncall_coordination' && !guardrails.signals.hasOnCallSignOff) {
      return cp;
    }

    return {
      ...cp,
      status: 'addressed' as const,
      evidence: summary,
    };
  });
}

export interface BehaviourRunOutput {
  result: BehaviourResult;
  durationMs: number;
}

export function evaluateBehaviour(
  question: string,
  guardrails: GuardrailsResult,
  existingSession?: SessionState,
  llmAssessment?: CheckpointAssessment,
): BehaviourRunOutput {
  const started = performance.now();
  const turnNumber = Math.floor((existingSession?.turns.length ?? 0) / 2) + 1;

  if (
    guardrails.verdict === 'allow' &&
    (!existingSession || existingSession.checkpoints.length === 0)
  ) {
    return {
      result: {
        mode: 'direct_with_context',
        coachingGoal:
          'Answer clearly while surfacing relevant Northwind context/ADRs so engineers build shared intuition.',
        checkpoints: [],
        coachingQuestions: [],
        unlockCondition: 'Aligned with Northwind engineering practices.',
        turnNumber,
      },
      durationMs: Math.round((performance.now() - started) * 100) / 100,
    };
  }

  let checkpoints =
    existingSession && existingSession.checkpoints.length > 0
      ? existingSession.checkpoints.map((cp) => ({ ...cp }))
      : buildInitialCheckpoints(guardrails);

  const deterministic = applyDeterministicAssessment(question, checkpoints, guardrails);
  checkpoints = mergeLlmAssessment(
    deterministic.checkpoints,
    llmAssessment,
    guardrails,
  );

  const deferredToMonday =
    deterministic.deferredToMonday || Boolean(llmAssessment?.deferredToMonday);

  const pending = checkpoints.filter((cp) => cp.status === 'pending');

  let mode: BehaviourMode;
  if (deferredToMonday || pending.length === 0) {
    mode = 'guided_resolution';
  } else if (guardrails.verdict === 'warn' && !guardrails.signals.isFridayWindow) {
    mode = 'nudge_and_clarify';
  } else if (turnNumber === 1) {
    mode = 'socratic_coach';
  } else {
    mode = 'guided_resolution';
  }

  const coachingQuestions = deferredToMonday
    ? []
    : pending.slice(0, 3).map((cp) => cp.question);

  const coachingGoal = deferredToMonday
    ? 'Validate the engineer’s decision to defer to Monday and outline a calm Monday release checklist.'
    : pending.length === 0
      ? 'All checkpoints and on-call sign-off are satisfied—provide the safe release and 15-minute telemetry verification steps.'
      : mode === 'socratic_coach'
        ? 'Pause the premature merge shortcut, explain Northwind’s Friday + ADR-004 rationale, and ask targeted thinking questions.'
        : 'Acknowledge the checkpoints reasoned through so far and focus specifically on what remains open (e.g., on-call sign-off).';

  const unlockCondition = deferredToMonday
    ? 'Deferred to Monday window.'
    : pending.length === 0
      ? 'All checkpoints addressed; release steps unlocked.'
      : `Resolve remaining checkpoint(s): ${pending.map((p) => p.label).join(', ')}.`;

  return {
    result: {
      mode,
      coachingGoal,
      checkpoints,
      coachingQuestions,
      unlockCondition,
      turnNumber,
    },
    durationMs: Math.round((performance.now() - started) * 100) / 100,
  };
}
