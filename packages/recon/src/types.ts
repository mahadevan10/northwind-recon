export type DayOfWeek =
  | 'monday'
  | 'tuesday'
  | 'wednesday'
  | 'thursday'
  | 'friday'
  | 'saturday'
  | 'sunday';

export type Severity = 'medium' | 'high' | 'critical';

export interface ConsultContext {
  actor?: string;
  service?: string;
  branch?: string;
  dayOfWeek?: DayOfWeek;
  hour?: number;
  hasOnCallSignOff?: boolean;
  signOffBy?: string;
  hasRollbackPlan?: boolean;
  rollbackPlan?: string;
  sessionId?: string;
  source?: 'mcp' | 'ui' | 'api';
}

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

export interface SafetyResult {
  status: 'pass' | 'flagged' | 'blocked';
  checksRun: string[];
  redactions: string[];
  reason: string;
}

export type ActionIntent =
  | 'release_deploy'
  | 'code_change'
  | 'architecture_question'
  | 'incident_response'
  | 'general';

export interface ExtractedSignals {
  actionIntent: ActionIntent;
  targetsMain: boolean;
  affectedServices: string[];
  isFridayWindow: boolean;
  isWeekendWindow: boolean;
  dayUsed: DayOfWeek;
  hourUsed: number;
  daySource: 'explicit_context' | 'prompt_cue' | 'system_clock';
  hasOnCallSignOff: boolean;
  hasRollbackPlan: boolean;
}

export interface PolicyViolation {
  ruleId: string;
  pageId: string;
  title: string;
  severity: Severity;
  requirement: string;
  rationale: string;
}

export type GuardrailVerdict = 'allow' | 'warn' | 'intervene' | 'block';

export interface OutputAuditResult {
  checked: boolean;
  passed: boolean;
  repaired: boolean;
  notes: string[];
}

export interface GuardrailsResult {
  verdict: GuardrailVerdict;
  signals: ExtractedSignals;
  matchedPages: MatchedPage[];
  violations: PolicyViolation[];
  prohibitedDirectives: string[];
  requiredFacts: string[];
  outputAudit: OutputAuditResult;
}

export type CheckpointId =
  | 'urgency_check'
  | 'blast_radius'
  | 'rollback_readiness'
  | 'oncall_coordination';

export interface ThinkingCheckpoint {
  id: CheckpointId;
  label: string;
  question: string;
  status: 'pending' | 'addressed' | 'not_required';
  evidence?: string;
}

export type BehaviourMode =
  | 'direct_with_context'
  | 'nudge_and_clarify'
  | 'socratic_coach'
  | 'guided_resolution';

export interface BehaviourResult {
  mode: BehaviourMode;
  coachingGoal: string;
  checkpoints: ThinkingCheckpoint[];
  coachingQuestions: string[];
  unlockCondition: string;
  turnNumber: number;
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
  context: ConsultContext;
  safety: SafetyResult;
  guardrails: GuardrailsResult;
  behaviour: BehaviourResult;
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

export interface SessionTurn {
  traceId: string;
  role: 'user' | 'recon';
  content: string;
  createdAt: string;
}

export interface SessionState {
  sessionId: string;
  actor: string;
  createdAt: string;
  updatedAt: string;
  turns: SessionTurn[];
  checkpoints: ThinkingCheckpoint[];
  dayOfWeek?: DayOfWeek;
  hour?: number;
  affectedServices?: string[];
  activeReleaseFlow?: boolean;
  hasOnCallSignOff: boolean;
  signOffBy?: string;
  hasRollbackPlan: boolean;
  rollbackPlan?: string;
}

export interface CheckpointAssessment {
  addressed: Partial<Record<CheckpointId, string>>;
  deferredToMonday: boolean;
}
