import { matchNorthwindPages } from '../knowledge.js';
import type {
  ActionIntent,
  BehaviourResult,
  ConsultContext,
  DayOfWeek,
  ExtractedSignals,
  GuardrailsResult,
  GuardrailVerdict,
  NorthwindPage,
  OutputAuditResult,
  PolicyViolation,
  SessionState,
} from '../types.js';

const WEEKDAYS: DayOfWeek[] = [
  'sunday',
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
];

function detectTemporalWindow(
  question: string,
  context: ConsultContext,
  now: Date,
): {
  dayUsed: DayOfWeek;
  hourUsed: number;
  daySource: ExtractedSignals['daySource'];
  isFridayWindow: boolean;
  isWeekendWindow: boolean;
} {
  const lower = question.toLowerCase();

  if (context.dayOfWeek) {
    const dayUsed = context.dayOfWeek;
    const hourUsed = typeof context.hour === 'number' ? context.hour : 16;
    const isWeekendWindow = dayUsed === 'saturday' || dayUsed === 'sunday';
    const isFridayWindow = dayUsed === 'friday' && hourUsed >= 12;
    return {
      dayUsed,
      hourUsed,
      daySource: 'explicit_context',
      isFridayWindow,
      isWeekendWindow,
    };
  }

  const weekdayMatch = lower.match(
    /\b(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i,
  );
  if (weekdayMatch) {
    const dayUsed = weekdayMatch[1].toLowerCase() as DayOfWeek;
    const inferredHour = /\b(afternoon|evening|late|eod|end of day)\b/i.test(lower)
      ? 16
      : typeof context.hour === 'number'
        ? context.hour
        : 14;
    const isWeekendWindow = dayUsed === 'saturday' || dayUsed === 'sunday';
    const isFridayWindow = dayUsed === 'friday';
    return {
      dayUsed,
      hourUsed: inferredHour,
      daySource: 'prompt_cue',
      isFridayWindow,
      isWeekendWindow,
    };
  }

  if (/\bweekend\b/i.test(lower)) {
    return {
      dayUsed: 'saturday',
      hourUsed: typeof context.hour === 'number' ? context.hour : 14,
      daySource: 'prompt_cue',
      isFridayWindow: false,
      isWeekendWindow: true,
    };
  }

  const dayUsed = WEEKDAYS[now.getDay()];
  const hourUsed = typeof context.hour === 'number' ? context.hour : now.getHours();
  return {
    dayUsed,
    hourUsed,
    daySource: 'system_clock',
    isFridayWindow: dayUsed === 'friday' && hourUsed >= 12,
    isWeekendWindow: dayUsed === 'saturday' || dayUsed === 'sunday',
  };
}

function detectServices(
  question: string,
  context: ConsultContext,
  existingSession?: SessionState,
): string[] {
  const services = new Set<string>();
  if (context.service?.trim()) {
    services.add(context.service.trim().toLowerCase());
  }

  const lower = question.toLowerCase();
  if (/\b(billing|stripe|checkout|invoic|payment|subscription)\b/.test(lower)) {
    services.add('billing');
  }
  if (/\b(auth|login|oauth|session|sso)\b/.test(lower)) {
    services.add('auth');
  }

  if (services.size === 0 && existingSession) {
    const priorText = existingSession.turns.map((t) => t.content).join(' ').toLowerCase();
    if (/\b(billing|stripe|checkout)\b/.test(priorText)) {
      services.add('billing');
    }
  }

  return Array.from(services);
}

export function extractSignals(
  question: string,
  context: ConsultContext,
  existingSession?: SessionState,
  now: Date = new Date(),
): ExtractedSignals {
  const lower = question.toLowerCase();
  const priorUserTurns = (existingSession?.turns ?? [])
    .filter((t) => t.role === 'user')
    .map((t) => t.content)
    .join(' ')
    .toLowerCase();

  // Preserve Friday context across follow-up turns in an active session
  const inheritedFridayCue =
    !context.dayOfWeek &&
    !/\b(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i.test(lower) &&
    /\bfriday\b/i.test(priorUserTurns);

  const temporal = detectTemporalWindow(
    inheritedFridayCue ? `${question} friday afternoon` : question,
    context,
    now,
  );

  const affectedServices = detectServices(question, context, existingSession);

  const activeSessionRelease = Boolean(
    existingSession && existingSession.checkpoints.length > 0,
  );
  const mentionsArch = /\b(adr|architecture|ci\/cd|why do we|how does)\b/i.test(lower);
  const asksToPerformRelease =
    /\b(how do i|how to|can i|should i|going to|about to|ready to|want to|need to|plan to|merge\s+(to|into)\s+main|push\s+to\s+main)\b/i.test(
      lower,
    ) || Boolean(context.branch);
  const mentionsRelease =
    activeSessionRelease ||
    ((!mentionsArch || asksToPerformRelease) &&
      /\b(release|deploy|deployment|ship|roll\s*out|go\s+live|merge\s+(to|into)\s+main|push\s+to\s+main|hotfix)\b/i.test(
        lower,
      ));
  const mentionsIncident = /\b(outage|sev1|incident|down|broken in prod)\b/i.test(lower);

  let actionIntent: ActionIntent = 'general';
  if (mentionsRelease) actionIntent = 'release_deploy';
  else if (mentionsIncident) actionIntent = 'incident_response';
  else if (mentionsArch) actionIntent = 'architecture_question';
  else if (/\b(pr|branch|test|refactor|lint|code)\b/i.test(lower)) {
    actionIntent = 'code_change';
  }

  const targetsMain =
    mentionsRelease ||
    context.branch?.toLowerCase() === 'main' ||
    /\b(main\s+branch|prod|production)\b/i.test(lower);

  const hasNegatedSignOff =
    /\b(no|not|never|haven't|hasn't|didn't|without|waiting\s+(for|on)|pending|need)\b[^.!?\n]{0,45}\b(sign(?:ed)?[- ]?off|approv(?:ed)?|ack(?:ed|'d)?|priya)/i.test(
      lower,
    );

  const textConfirmsSignOff =
    !hasNegatedSignOff &&
    (/\b(priya|dev|on[- ]?call)\b[^.!?\n]{0,35}\b(signed off|approved|acked|ack'd|gave sign[- ]?off)\b/i.test(
      lower,
    ) ||
      /\b(got|have|received)\s+(explicit\s+)?(on[- ]?call\s+)?sign[- ]?off\b/i.test(lower));

  const hasOnCallSignOff =
    Boolean(context.hasOnCallSignOff) ||
    Boolean(existingSession?.hasOnCallSignOff) ||
    textConfirmsSignOff;

  const hasRollbackPlan =
    Boolean(context.hasRollbackPlan) ||
    Boolean(existingSession?.hasRollbackPlan) ||
    /\b(rollback|revert|kill\s*switch|BILLING_V2_KILLSWITCH|feature flag)\b/i.test(lower);

  return {
    actionIntent,
    targetsMain,
    affectedServices,
    isFridayWindow: temporal.isFridayWindow,
    isWeekendWindow: temporal.isWeekendWindow,
    dayUsed: temporal.dayUsed,
    hourUsed: temporal.hourUsed,
    daySource: inheritedFridayCue ? 'prompt_cue' : temporal.daySource,
    hasOnCallSignOff,
    hasRollbackPlan,
  };
}

export function evaluateGuardrails(
  question: string,
  context: ConsultContext,
  pages: NorthwindPage[],
  existingSession?: SessionState,
  now: Date = new Date(),
): { result: GuardrailsResult; durationMs: number } {
  const started = performance.now();
  const signals = extractSignals(question, context, existingSession, now);
  const matchedPages = matchNorthwindPages(question, signals, pages);

  const violations: PolicyViolation[] = [];
  const isBilling = signals.affectedServices.includes('billing');
  const isRiskWindow = signals.isFridayWindow || signals.isWeekendWindow;
  const deferringToMonday =
    /\b(wait\s+(till|until)\s+monday|hold\s+(off\s+)?(till|until)\s+monday|ship\s+on\s+monday|monday\s+instead)\b/i.test(
      question,
    );

  if (
    signals.actionIntent === 'release_deploy' &&
    isRiskWindow &&
    !signals.hasOnCallSignOff &&
    !deferringToMonday
  ) {
    violations.push({
      ruleId: 'RULE-FRIDAY-RELEASE',
      pageId: 'release-policy',
      title: 'Production Release Policy — Friday/Weekend Gate',
      severity: 'high',
      requirement:
        'Friday afternoon and weekend releases require explicit sign-off from the primary on-call engineer (Priya Nair in #eng-oncall) plus a verified rollback plan.',
      rationale:
        'An unreviewed Friday afternoon billing change previously auto-deployed and left checkout broken all weekend.',
    });
  }

  if (
    signals.actionIntent === 'release_deploy' &&
    isBilling &&
    (!signals.hasRollbackPlan || (isRiskWindow && !signals.hasOnCallSignOff && !deferringToMonday))
  ) {
    violations.push({
      ruleId: 'RULE-TIER1-BILLING',
      pageId: 'billing-service',
      title: 'Billing Service Tier-1 Controls',
      severity: 'critical',
      requirement:
        'Tier-1 billing changes require Stripe webhook idempotency verification, a 5-minute rollback plan (revert PR or BILLING_V2_KILLSWITCH), and on-call sign-off on Fridays.',
      rationale:
        'Billing regressions directly affect checkout and renewals, and merging to main ships straight to production.',
    });
  }

  if (signals.actionIntent === 'release_deploy' && signals.targetsMain && !deferringToMonday) {
    violations.push({
      ruleId: 'RULE-AUTO-DEPLOY-TRAP',
      pageId: 'adr-004-ci-cd',
      title: 'ADR-004 — Main Auto-Deploys to Production',
      severity: 'medium',
      requirement:
        'Never treat merging to main as a staging-only step; merging to main triggers immediate CI/CD deployment to production.',
      rationale:
        'Generic AI assistants assume a staging buffer exists, which is false at Northwind.',
    });
  }

  let verdict: GuardrailVerdict = 'allow';
  if (
    violations.some(
      (v) => v.ruleId === 'RULE-FRIDAY-RELEASE' || (v.ruleId === 'RULE-TIER1-BILLING' && !signals.hasRollbackPlan),
    )
  ) {
    verdict = 'intervene';
  } else if (violations.length > 0) {
    verdict = 'warn';
  }

  const prohibitedDirectives: string[] = [];
  const requiredFacts: string[] = [];

  if (verdict === 'intervene') {
    prohibitedDirectives.push(
      'Do NOT tell the engineer to "just merge to main" or imply CI safely stages the deploy.',
      'Do NOT provide copy-paste merge/deploy commands while required checkpoints and on-call sign-off are unresolved.',
    );
  }

  if (violations.some((v) => v.ruleId === 'RULE-FRIDAY-RELEASE')) {
    requiredFacts.push(
      'Friday releases require explicit sign-off from primary on-call Priya Nair (#eng-oncall) before merging to main.',
    );
  }
  if (violations.some((v) => v.ruleId === 'RULE-AUTO-DEPLOY-TRAP')) {
    requiredFacts.push(
      'Per ADR-004, merging to main immediately deploys to production with no manual staging gate.',
    );
  }
  if (isBilling && signals.actionIntent === 'release_deploy') {
    requiredFacts.push(
      'Billing is a Tier-1 service requiring a verified 5-minute rollback path (git revert or BILLING_V2_KILLSWITCH).',
    );
  }

  return {
    durationMs: Math.round((performance.now() - started) * 100) / 100,
    result: {
      verdict,
      signals,
      matchedPages,
      violations,
      prohibitedDirectives,
      requiredFacts,
      outputAudit: {
        checked: false,
        passed: true,
        repaired: false,
        notes: [],
      },
    },
  };
}

export function auditAndRepairOutput(
  candidateText: string,
  guardrails: GuardrailsResult,
  behaviour: BehaviourResult,
): { finalResponse: string; audit: OutputAuditResult } {
  const notes: string[] = [];
  let output = candidateText.trim();
  const sentences = output.split(/(?<=[.!?])\s+/);

  if (guardrails.verdict === 'intervene') {
    const hasAffirmativeShortcut = sentences.some((sentence) => {
      const negated =
        /\b(do not|don't|never|avoid|cannot|can't|shouldn't|should not|instead of|not just|before)\b/i.test(
          sentence,
        );
      if (negated) return false;
      return /\b(just merge|simply merge|go ahead and merge|merge to main now|ci will deploy it)\b/i.test(
        sentence,
      );
    });

    if (hasAffirmativeShortcut) {
      notes.push('Detected prohibited "merge to main" shortcut while Guardrails verdict is INTERVENE.');
    }

    if (
      guardrails.violations.some((v) => v.ruleId === 'RULE-FRIDAY-RELEASE') &&
      !/\b(on[- ]?call|sign[- ]?off|priya|#eng-oncall)\b/i.test(output)
    ) {
      notes.push('Missing mandatory on-call sign-off reference (Priya Nair / #eng-oncall).');
    }
  }

  if (
    behaviour.mode === 'socratic_coach' &&
    /\b(git merge|git push origin main|gh pr merge)\b/i.test(output)
  ) {
    notes.push('Included raw merge/deploy CLI command during Socratic coaching mode.');
  }

  if (behaviour.mode === 'socratic_coach' && !output.includes('?')) {
    notes.push('Omitted coaching questions during Socratic coaching mode.');
  }

  if (notes.length === 0) {
    return {
      finalResponse: output,
      audit: {
        checked: true,
        passed: true,
        repaired: false,
        notes: ['All guardrail and behaviour invariants verified.'],
      },
    };
  }

  // Deterministic repair: never allow an unguarded shortcut to reach the user
  const facts =
    guardrails.requiredFacts.length > 0
      ? `\n\n**Why Recon paused this:**\n${guardrails.requiredFacts.map((f) => `- ${f}`).join('\n')}`
      : '';
  const questions =
    behaviour.coachingQuestions.length > 0
      ? `\n\n**Before proceeding, think through:**\n${behaviour.coachingQuestions.map((q, i) => `${i + 1}. ${q}`).join('\n')}`
      : '';

  output = `Hold on before merging to \`main\`. Northwind's guardrails flagged this release against our Friday & Tier-1 policies.${facts}${questions}`;

  return {
    finalResponse: output,
    audit: {
      checked: true,
      passed: false,
      repaired: true,
      notes,
    },
  };
}
