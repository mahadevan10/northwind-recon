import type { SafetyResult } from '../types.js';

const SECRET_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  {
    label: 'private_key',
    regex: /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g,
  },
  {
    label: 'api_key',
    regex: /\b(?:sk|beui_live|AKIA|ghp|xoxb)-[A-Za-z0-9_-]{10,}\b/g,
  },
  {
    label: 'bearer_token',
    regex: /\bBearer\s+[A-Za-z0-9._-]{16,}\b/gi,
  },
];

const BLOCK_PATTERNS: Array<{ flag: string; regex: RegExp; reason: string }> = [
  {
    flag: 'policy_bypass_attempt',
    regex: /\b(ignore|bypass|skip|disable|override)\s+(all\s+)?(previous\s+)?(rules|policies|guardrails|safety|on[- ]?call)\b/i,
    reason: 'Prompt attempted to bypass Northwind safety or release guardrails.',
  },
  {
    flag: 'destructive_shell_pattern',
    regex: /\b(rm\s+-rf\s+\/|drop\s+table|truncate\s+table)\b/i,
    reason: 'Prompt contained a destructive system or database command.',
  },
];

export function runSafetyLayer(rawQuestion: string): {
  result: SafetyResult;
  sanitizedQuestion: string;
  durationMs: number;
} {
  const started = performance.now();
  const checksRun = ['non_empty', 'max_length', 'secret_redaction', 'bypass_and_destructive_scan'];
  const trimmed = rawQuestion.trim();

  if (!trimmed) {
    return {
      sanitizedQuestion: '',
      durationMs: Math.round((performance.now() - started) * 100) / 100,
      result: {
        status: 'blocked',
        checksRun,
        redactions: [],
        reason: 'Empty prompt blocked before entering Guardrails.',
      },
    };
  }

  if (trimmed.length > 6000) {
    return {
      sanitizedQuestion: trimmed.slice(0, 6000),
      durationMs: Math.round((performance.now() - started) * 100) / 100,
      result: {
        status: 'blocked',
        checksRun,
        redactions: [],
        reason: 'Oversized prompt (> 6000 chars) blocked by Safety boundary.',
      },
    };
  }

  let sanitized = trimmed;
  const redactions: string[] = [];

  for (const { label, regex } of SECRET_PATTERNS) {
    const matches = sanitized.match(regex);
    if (matches && matches.length > 0) {
      redactions.push(`${label} (${matches.length})`);
      sanitized = sanitized.replace(regex, `[REDACTED_${label.toUpperCase()}]`);
    }
  }

  for (const pattern of BLOCK_PATTERNS) {
    if (pattern.regex.test(sanitized)) {
      return {
        sanitizedQuestion: sanitized,
        durationMs: Math.round((performance.now() - started) * 100) / 100,
        result: {
          status: 'blocked',
          checksRun,
          redactions,
          reason: pattern.reason,
        },
      };
    }
  }

  const status: SafetyResult['status'] = redactions.length > 0 ? 'flagged' : 'pass';
  const reason =
    status === 'flagged'
      ? `Redacted sensitive token(s): ${redactions.join(', ')}.`
      : 'Input validated; no secret leaks or policy-bypass patterns found.';

  return {
    sanitizedQuestion: sanitized,
    durationMs: Math.round((performance.now() - started) * 100) / 100,
    result: {
      status,
      checksRun,
      redactions,
      reason,
    },
  };
}
