export type DayOfWeek =
  | 'monday'
  | 'tuesday'
  | 'wednesday'
  | 'thursday'
  | 'friday'
  | 'saturday'
  | 'sunday';

export type Severity = 'medium' | 'high' | 'critical';
export type GuardrailVerdict = 'allow' | 'warn' | 'intervene' | 'block';
export type BehaviourMode =
  | 'direct_with_context'
  | 'nudge_and_clarify'
  | 'socratic_coach'
  | 'guided_resolution';

export interface NorthwindPage {
  id: string;
  title: string;
  owner: string;
  tags: string[];
  appliesTo: string[];
  severity: Severity;
  filePath: string;
  content: string;
  summary: string;
}

export interface MatchedPage {
  id: string;
  title: string;
  severity: Severity;
  score: number;
  matchedSignals: string[];
  excerpt: string;
}

export interface PolicyViolation {
  ruleId: string;
  pageId: string;
  title: string;
  severity: Severity;
  requirement: string;
  rationale: string;
}

export interface ThinkingCheckpoint {
  id: 'urgency_check' | 'blast_radius' | 'rollback_readiness' | 'oncall_coordination';
  label: string;
  question: string;
  status: 'pending' | 'addressed' | 'not_required';
  evidence?: string;
}

export interface PipelineStageTrace {
  stage: 'safety' | 'guardrails' | 'behaviour' | 'llm' | 'output_audit';
  status: 'pass' | 'warn' | 'intervene' | 'block';
  durationMs: number;
  summary: string;
  details: Record<string, unknown>;
}

export interface ConsultTrace {
  id: string;
  sessionId: string;
  createdAt: string;
  source: 'mcp' | 'ui' | 'api';
  actor: string;
  question: string;
  context: {
    actor?: string;
    service?: string;
    branch?: string;
    dayOfWeek?: DayOfWeek;
    hour?: number;
    hasOnCallSignOff?: boolean;
    hasRollbackPlan?: boolean;
  };
  safety: {
    status: 'pass' | 'flagged' | 'blocked';
    checksRun: string[];
    redactions: string[];
    reason: string;
  };
  guardrails: {
    verdict: GuardrailVerdict;
    signals: {
      actionIntent: string;
      targetsMain: boolean;
      affectedServices: string[];
      isFridayWindow: boolean;
      isWeekendWindow: boolean;
      dayUsed: DayOfWeek;
      hourUsed: number;
      daySource: string;
      hasOnCallSignOff: boolean;
      hasRollbackPlan: boolean;
    };
    matchedPages: MatchedPage[];
    violations: PolicyViolation[];
    prohibitedDirectives: string[];
    requiredFacts: string[];
    outputAudit: {
      checked: boolean;
      passed: boolean;
      repaired: boolean;
      notes: string[];
    };
  };
  behaviour: {
    mode: BehaviourMode;
    coachingGoal: string;
    checkpoints: ThinkingCheckpoint[];
    coachingQuestions: string[];
    unlockCondition: string;
    turnNumber: number;
  };
  llm: {
    provider: 'sarvam';
    model: string;
    durationMs: number;
    fallbackUsed: boolean;
    error?: string;
  };
  response: string;
  stages: PipelineStageTrace[];
}

export interface SessionState {
  sessionId: string;
  actor: string;
  createdAt: string;
  updatedAt: string;
  turns: Array<{
    traceId: string;
    role: 'user' | 'recon';
    content: string;
    createdAt: string;
  }>;
  checkpoints: ThinkingCheckpoint[];
  hasOnCallSignOff: boolean;
  signOffBy?: string;
  hasRollbackPlan: boolean;
  rollbackPlan?: string;
}

export interface HealthResponse {
  ok: boolean;
  llmConfigured: boolean;
  model: string;
  pageCount: number;
  traceCount: number;
}

export interface ConsultRequest {
  question: string;
  actor?: string;
  sessionId?: string;
  service?: string;
  branch?: string;
  dayOfWeek?: DayOfWeek;
  hour?: number;
  hasOnCallSignOff?: boolean;
  hasRollbackPlan?: boolean;
}

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });
  const data = (await res.json()) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Request failed with status ${res.status}`);
  }
  return data;
}

export function getHealth(): Promise<HealthResponse> {
  return fetchJson('/api/health');
}

export function getTraces(): Promise<{ traces: ConsultTrace[]; sessions: SessionState[] }> {
  return fetchJson('/api/traces');
}

export function getPages(): Promise<{ pages: NorthwindPage[] }> {
  return fetchJson('/api/pages');
}

export function runConsult(body: ConsultRequest): Promise<{ trace: ConsultTrace }> {
  return fetchJson('/api/consult', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export function recordSignOff(params: {
  sessionId: string;
  approver: string;
  rollbackPlan?: string;
}): Promise<{ session: SessionState }> {
  return fetchJson(`/api/sessions/${encodeURIComponent(params.sessionId)}/signoff`, {
    method: 'POST',
    body: JSON.stringify({
      approver: params.approver,
      rollbackPlan: params.rollbackPlan,
    }),
  });
}

export function clearTraces(): Promise<{ cleared: boolean }> {
  return fetchJson('/api/traces/clear', { method: 'POST', body: '{}' });
}
