import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  BookOpen,
  Bot,
  CheckCircle2,
  Clock,
  FileText,
  GitBranch,
  Play,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  AgentActivity,
  type AgentActivityItem,
} from '@/components/agents/agent-activity';
import { ApprovalCard } from '@/components/agents/approval-card';
import { Citations, type CitationItem } from '@/components/agents/citations';
import {
  Alert,
  AlertContent,
  AlertDescription,
  AlertIcon,
  AlertTitle,
} from '@/components/motion/alert';
import {
  AnimatedBadge,
  type AnimatedBadgeStatus,
} from '@/components/motion/animated-badge';
import { BouncyAccordion } from '@/components/motion/bouncy-accordion';
import { Button } from '@/components/motion/button';
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/motion/card';
import {
  clearTraces,
  getHealth,
  getPages,
  getTraces,
  recordSignOff,
  runConsult,
  type ConsultTrace,
  type DayOfWeek,
  type GuardrailVerdict,
} from '@/lib/api';
import { cn } from '@/lib/utils';
import { useReconStore, type VerdictFilter } from '@/store/useReconStore';

function verdictBadgeStatus(verdict: GuardrailVerdict): AnimatedBadgeStatus {
  switch (verdict) {
    case 'allow':
      return 'success';
    case 'warn':
      return 'warning';
    case 'intervene':
      return 'warning';
    case 'block':
      return 'danger';
  }
}

function alertVariantForVerdict(verdict: GuardrailVerdict) {
  switch (verdict) {
    case 'allow':
      return 'success' as const;
    case 'warn':
      return 'info' as const;
    case 'intervene':
      return 'warning' as const;
    case 'block':
      return 'destructive' as const;
  }
}

function formatTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return iso;
  }
}

function renderInlineMarkdown(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-foreground">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={idx}
          className="rounded bg-muted px-1.5 py-0.5 font-mono text-[12px] text-foreground"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return part;
  });
}

function ReconMarkdown({ content }: { content: string }) {
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  return (
    <div className="space-y-2 text-sm leading-relaxed break-words">
      {lines.map((line, i) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={i} className="h-1" />;
        if (trimmed.startsWith('> ')) {
          return (
            <blockquote
              key={i}
              className="border-l-2 border-primary/50 bg-muted/40 px-3 py-2 text-xs leading-relaxed text-foreground/90 rounded-r-lg"
            >
              {renderInlineMarkdown(trimmed.slice(2))}
            </blockquote>
          );
        }
        if (/^[-*]\s+/.test(trimmed)) {
          return (
            <div key={i} className="flex gap-2 pl-1">
              <span className="mt-2 size-1.5 shrink-0 rounded-full bg-primary/60" />
              <span className="min-w-0 flex-1">
                {renderInlineMarkdown(trimmed.replace(/^[-*]\s+/, ''))}
              </span>
            </div>
          );
        }
        if (/^\d+\.\s+/.test(trimmed)) {
          const num = trimmed.match(/^(\d+\.)\s+/)?.[1] ?? '•';
          return (
            <div key={i} className="flex gap-2 pl-1">
              <span className="shrink-0 font-semibold text-primary/80">{num}</span>
              <span className="min-w-0 flex-1">
                {renderInlineMarkdown(trimmed.replace(/^\d+\.\s+/, ''))}
              </span>
            </div>
          );
        }
        return <p key={i}>{renderInlineMarkdown(trimmed)}</p>;
      })}
    </div>
  );
}

const DAYS: DayOfWeek[] = [
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday',
];

export default function App() {
  const queryClient = useQueryClient();
  const {
    selectedTraceId,
    verdictFilter,
    activeSessionId,
    dayOfWeek,
    hour,
    service,
    actor,
    promptDraft,
    showPagesModal,
    setSelectedTraceId,
    setVerdictFilter,
    setActiveSessionId,
    setDayOfWeek,
    setHour,
    setService,
    setActor,
    setPromptDraft,
    setShowPagesModal,
    loadMayaFridayPreset,
    loadTuesdayPreset,
  } = useReconStore();

  const [followUpDraft, setFollowUpDraft] = useState(
    "This fixes an active checkout double-charge affecting 5% of retries, and we have BILLING_V2_KILLSWITCH for a 30-second rollback. I haven't asked Priya yet.",
  );

  const healthQuery = useQuery({
    queryKey: ['recon', 'health'],
    queryFn: getHealth,
    refetchInterval: 5_000,
  });

  const tracesQuery = useQuery({
    queryKey: ['recon', 'traces'],
    queryFn: getTraces,
    refetchInterval: 2_500,
  });

  const pagesQuery = useQuery({
    queryKey: ['recon', 'pages'],
    queryFn: getPages,
  });

  const consultMutation = useMutation({
    mutationFn: runConsult,
    onSuccess: ({ trace }) => {
      setSelectedTraceId(trace.id);
      setActiveSessionId(trace.sessionId);
      void queryClient.invalidateQueries({ queryKey: ['recon', 'traces'] });
      void queryClient.invalidateQueries({ queryKey: ['recon', 'health'] });
    },
  });

  const signOffMutation = useMutation({
    mutationFn: recordSignOff,
    onSuccess: async (_data, variables) => {
      await queryClient.invalidateQueries({ queryKey: ['recon', 'traces'] });
      consultMutation.mutate({
        question: 'Priya Nair approved in #eng-oncall. Ready to proceed with the release?',
        actor,
        sessionId: variables.sessionId,
        dayOfWeek,
        hour,
        service: service || undefined,
        hasOnCallSignOff: true,
        hasRollbackPlan: true,
      });
    },
  });

  const clearMutation = useMutation({
    mutationFn: clearTraces,
    onSuccess: () => {
      setSelectedTraceId(null);
      setActiveSessionId(null);
      void queryClient.invalidateQueries({ queryKey: ['recon', 'traces'] });
      void queryClient.invalidateQueries({ queryKey: ['recon', 'health'] });
    },
  });

  const allTraces = tracesQuery.data?.traces ?? [];
  const sessions = tracesQuery.data?.sessions ?? [];
  const pages = pagesQuery.data?.pages ?? [];

  const filteredTraces = useMemo(() => {
    if (verdictFilter === 'all') return allTraces;
    return allTraces.filter((t) => t.guardrails.verdict === verdictFilter);
  }, [allTraces, verdictFilter]);

  const selectedTrace: ConsultTrace | undefined = useMemo(() => {
    if (selectedTraceId) {
      const exact = allTraces.find((t) => t.id === selectedTraceId);
      if (exact) return exact;
    }
    return filteredTraces[0] ?? allTraces[0];
  }, [allTraces, filteredTraces, selectedTraceId]);

  const activeSession = useMemo(() => {
    if (!selectedTrace) return undefined;
    return sessions.find((s) => s.sessionId === selectedTrace.sessionId);
  }, [selectedTrace, sessions]);

  const activityItems: AgentActivityItem[] = useMemo(() => {
    if (!selectedTrace) return [];
    return selectedTrace.stages.map((stage) => ({
      id: stage.stage,
      type: 'trace' as const,
      kind:
        stage.stage === 'safety'
          ? 'read'
          : stage.stage === 'guardrails'
            ? 'read'
            : stage.stage === 'behaviour'
              ? 'thinking'
              : stage.stage === 'llm'
                ? 'message'
                : 'write',
      label: `${stage.stage.replace('_', ' ').toUpperCase()} · ${stage.status.toUpperCase()} (${stage.durationMs}ms)`,
      detail: stage.summary,
    }));
  }, [selectedTrace]);

  const citationItems: CitationItem[] = useMemo(() => {
    if (!selectedTrace) return [];
    return selectedTrace.guardrails.matchedPages.map((mp) => ({
      id: mp.id,
      title: `${mp.title} (score ${mp.score})`,
      domain: mp.matchedSignals.join(' · '),
      icon: <FileText className="size-3.5 text-muted-foreground" />,
    }));
  }, [selectedTrace]);

  const pipelineAccordionItems = useMemo(() => {
    if (!selectedTrace) return [];
    return selectedTrace.stages.map((stage) => ({
      id: stage.stage,
      title: `${stage.stage.replace('_', ' ').toUpperCase()} — ${stage.summary}`,
      description: (
        <pre className="mt-1 overflow-x-auto rounded-lg bg-muted/70 p-2.5 text-xs text-foreground/90">
          {JSON.stringify(stage.details, null, 2)}
        </pre>
      ),
    }));
  }, [selectedTrace]);

  const northwindAccordionItems = useMemo(() => {
    return pages.map((page) => ({
      id: page.id,
      title: `${page.title} [${page.severity.toUpperCase()}]`,
      icon: <BookOpen className="size-4 text-muted-foreground" />,
      description: (
        <div className="space-y-2 text-xs leading-relaxed">
          <div className="text-muted-foreground">
            Owner: <span className="font-medium text-foreground">{page.owner}</span> · Tags:{' '}
            {page.tags.join(', ')}
          </div>
          <pre className="whitespace-pre-wrap rounded-lg bg-muted/60 p-3 font-sans text-xs text-foreground">
            {page.content}
          </pre>
        </div>
      ),
    }));
  }, [pages]);

  const needsOnCallApproval =
    selectedTrace?.behaviour.checkpoints.some(
      (cp) => cp.id === 'oncall_coordination' && cp.status === 'pending',
    ) && !activeSession?.hasOnCallSignOff;

  const handleRunConsult = (e: React.FormEvent) => {
    e.preventDefault();
    if (!promptDraft.trim() || consultMutation.isPending) return;
    consultMutation.mutate({
      question: promptDraft.trim(),
      actor: actor.trim() || 'Maya',
      dayOfWeek,
      hour,
      service: service.trim() || undefined,
    });
  };

  const handleFollowUp = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTrace || !followUpDraft.trim() || consultMutation.isPending) return;
    consultMutation.mutate({
      question: followUpDraft.trim(),
      actor: selectedTrace.actor,
      sessionId: selectedTrace.sessionId,
      dayOfWeek: selectedTrace.guardrails.signals.dayUsed,
      hour: selectedTrace.guardrails.signals.hourUsed,
      service: selectedTrace.guardrails.signals.affectedServices[0],
    });
  };

  return (
    <div className="min-h-screen overflow-x-hidden bg-background text-foreground">
      {/* Top Bar */}
      <header className="sticky top-0 z-20 border-b border-border bg-background/90 backdrop-blur">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-5 py-3">
          <div className="flex items-center gap-3">
            <div className="flex size-9 items-center justify-center rounded-xl bg-primary text-primary-foreground">
              <ShieldCheck className="size-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-semibold tracking-tight">
                  Northwind Recon
                </h1>
                <AnimatedBadge status="info" size="sm">
                  MCP + Harness Inspector
                </AnimatedBadge>
              </div>
              <p className="text-xs text-muted-foreground">
                Safety → Guardrails → Behaviour → Sarvam LLM → Output Audit
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <AnimatedBadge
              status={healthQuery.data?.llmConfigured ? 'success' : 'warning'}
              size="sm"
            >
              {healthQuery.data?.llmConfigured
                ? `Sarvam: ${healthQuery.data.model}`
                : 'SARVAM_API_KEY missing in .env'}
            </AnimatedBadge>

            <Button
              variant="outline"
              size="sm"
              onClick={() => setShowPagesModal(!showPagesModal)}
            >
              <BookOpen className="size-3.5" />
              Northwind Pages ({pages.length})
            </Button>

            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                void tracesQuery.refetch();
                void healthQuery.refetch();
              }}
            >
              <RefreshCw
                className={cn(
                  'size-3.5',
                  tracesQuery.isFetching && 'animate-spin',
                )}
              />
              Live ({allTraces.length})
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1440px] space-y-4 px-5 py-5">
        {!healthQuery.data?.llmConfigured && healthQuery.isSuccess && (
          <Alert variant="warning">
            <AlertIcon />
            <AlertContent>
              <AlertTitle>SARVAM_API_KEY is not configured</AlertTitle>
              <AlertDescription>
                Add <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs">SARVAM_API_KEY</code> to{' '}
                <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs">.env</code> at the repo root and restart the server to run live Sarvam completions.
              </AlertDescription>
            </AlertContent>
          </Alert>
        )}

        {consultMutation.isError && (
          <Alert variant="destructive">
            <AlertIcon />
            <AlertContent>
              <AlertTitle>Consultation failed</AlertTitle>
              <AlertDescription>{consultMutation.error.message}</AlertDescription>
            </AlertContent>
          </Alert>
        )}

        {/* Inline Northwind Pages Browser */}
        {showPagesModal && (
          <Card size="compact">
            <CardHeader>
              <CardTitle as="h2">Northwind Company Pages</CardTitle>
              <CardDescription>
                Markdown policies, ADRs, on-call roster, and Q4 goals loaded dynamically by the Guardrails layer.
              </CardDescription>
              <CardAction>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setShowPagesModal(false)}
                >
                  Close
                </Button>
              </CardAction>
            </CardHeader>
            <CardContent>
              <BouncyAccordion items={northwindAccordionItems} defaultValue="release-policy" />
            </CardContent>
          </Card>
        )}

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[340px_minmax(0,1fr)]">
          {/* Left Rail: Simulator + Trace History */}
          <div className="min-w-0 space-y-4">
            <Card size="compact">
              <CardHeader>
                <CardTitle as="h2" className="flex items-center gap-2 text-sm">
                  <Sparkles className="size-4 text-primary" />
                  Test Harness / Simulator
                </CardTitle>
                <CardDescription className="text-xs">
                  Simulate an engineer prompt or watch live MCP calls from Claude / Cursor.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="flex flex-wrap gap-1.5">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={loadMayaFridayPreset}
                  >
                    Maya · Friday Billing
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={loadTuesdayPreset}
                  >
                    Alex · Tuesday ADR
                  </Button>
                </div>

                <form onSubmit={handleRunConsult} className="space-y-2.5">
                  <div className="grid grid-cols-2 gap-2">
                    <label className="text-xs text-muted-foreground">
                      Engineer
                      <input
                        value={actor}
                        onChange={(e) => setActor(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-input bg-background px-2.5 py-1.5 text-xs text-foreground"
                      />
                    </label>
                    <label className="text-xs text-muted-foreground">
                      Service
                      <input
                        value={service}
                        placeholder="e.g. billing"
                        onChange={(e) => setService(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-input bg-background px-2.5 py-1.5 text-xs text-foreground"
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <label className="text-xs text-muted-foreground">
                      Day
                      <select
                        value={dayOfWeek}
                        onChange={(e) => setDayOfWeek(e.target.value as DayOfWeek)}
                        className="mt-1 w-full rounded-lg border border-input bg-background px-2 py-1.5 text-xs capitalize text-foreground"
                      >
                        {DAYS.map((d) => (
                          <option key={d} value={d}>
                            {d}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="text-xs text-muted-foreground">
                      Hour (24h)
                      <input
                        type="number"
                        min={0}
                        max={23}
                        value={hour}
                        onChange={(e) => setHour(Number(e.target.value))}
                        className="mt-1 w-full rounded-lg border border-input bg-background px-2.5 py-1.5 text-xs text-foreground"
                      />
                    </label>
                  </div>

                  <label className="block text-xs text-muted-foreground">
                    Developer Question
                    <textarea
                      rows={3}
                      value={promptDraft}
                      onChange={(e) => setPromptDraft(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-input bg-background p-2.5 text-xs leading-relaxed text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                      placeholder="Ask Recon anything..."
                    />
                  </label>

                  <Button
                    type="submit"
                    size="sm"
                    className="w-full"
                    disabled={consultMutation.isPending}
                  >
                    <Play className="size-3.5" />
                    {consultMutation.isPending
                      ? 'Running Recon Harness...'
                      : 'Run Through Recon'}
                  </Button>
                </form>
              </CardContent>
            </Card>

            <Card size="compact">
              <CardHeader>
                <CardTitle as="h2" className="text-sm">
                  Intercepted Traces
                </CardTitle>
                <CardAction>
                  {allTraces.length > 0 && (
                    <Button
                      variant="ghost"
                      size="icon"
                      title="Clear trace history"
                      onClick={() => clearMutation.mutate()}
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  )}
                </CardAction>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="flex flex-wrap gap-1">
                  {(['all', 'intervene', 'warn', 'allow', 'block'] as VerdictFilter[]).map(
                    (filter) => (
                      <button
                        key={filter}
                        type="button"
                        onClick={() => setVerdictFilter(filter)}
                        className={cn(
                          'rounded-full px-2.5 py-1 text-[11px] font-medium capitalize transition-colors',
                          verdictFilter === filter
                            ? 'bg-primary text-primary-foreground'
                            : 'bg-muted text-muted-foreground hover:text-foreground',
                        )}
                      >
                        {filter}
                      </button>
                    ),
                  )}
                </div>

                {filteredTraces.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
                    No traces yet. Run Maya’s Friday preset above or call{' '}
                    <code className="font-mono">recon_consult</code> via MCP.
                  </div>
                ) : (
                  <div className="max-h-[420px] space-y-2 overflow-y-auto pr-1">
                    {filteredTraces.map((trace) => {
                      const isSelected = trace.id === selectedTrace?.id;
                      return (
                        <button
                          key={trace.id}
                          type="button"
                          onClick={() => {
                            setSelectedTraceId(trace.id);
                            setActiveSessionId(trace.sessionId);
                          }}
                          className={cn(
                            'w-full rounded-xl border p-3 text-left transition-all',
                            isSelected
                              ? 'border-primary bg-accent/60 shadow-xs'
                              : 'border-border bg-card hover:border-border-strong',
                          )}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-medium">
                              {trace.actor} ·{' '}
                              <span className="uppercase text-muted-foreground">
                                {trace.source}
                              </span>
                            </span>
                            <AnimatedBadge
                              status={verdictBadgeStatus(trace.guardrails.verdict)}
                              size="sm"
                            >
                              {trace.guardrails.verdict.toUpperCase()}
                            </AnimatedBadge>
                          </div>
                          <p className="mt-1.5 line-clamp-2 text-xs text-muted-foreground">
                            {trace.question}
                          </p>
                          <div className="mt-2 flex items-center justify-between text-[11px] text-muted-foreground">
                            <span>{trace.behaviour.mode}</span>
                            <span>{formatTime(trace.createdAt)}</span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Right Panel: Decision Inspector */}
          <div className="min-w-0 space-y-4">
            {!selectedTrace ? (
              <Card>
                <CardHeader>
                  <CardTitle as="h2">Recon Decision Inspector</CardTitle>
                  <CardDescription>
                    Click <strong>“Maya · Friday Billing”</strong> and run the harness to inspect how Safety, Guardrails, and Behaviour work together before Sarvam answers.
                  </CardDescription>
                </CardHeader>
              </Card>
            ) : (
              <>
                <Alert variant={alertVariantForVerdict(selectedTrace.guardrails.verdict)}>
                  <AlertIcon />
                  <AlertContent>
                    <AlertTitle className="flex flex-wrap items-center gap-2">
                      <span>
                        Guardrails: {selectedTrace.guardrails.verdict.toUpperCase()} · Behaviour:{' '}
                        {selectedTrace.behaviour.mode}
                      </span>
                      <span className="text-xs font-normal text-muted-foreground">
                        (Turn {selectedTrace.behaviour.turnNumber} · Session{' '}
                        <code className="font-mono">{selectedTrace.sessionId}</code>)
                      </span>
                    </AlertTitle>
                    <AlertDescription>
                      {selectedTrace.behaviour.coachingGoal}
                    </AlertDescription>
                  </AlertContent>
                </Alert>

                {/* Conversation & Response Card */}
                <Card>
                  <CardHeader>
                    <CardTitle as="h2" className="flex items-center gap-2">
                      <Bot className="size-4 text-primary" />
                      Prompt & Recon Coaching Output
                    </CardTitle>
                    <CardDescription>
                      Context detected: <strong className="capitalize">{selectedTrace.guardrails.signals.dayUsed}</strong>{' '}
                      ({selectedTrace.guardrails.signals.hourUsed}:00,{' '}
                      {selectedTrace.guardrails.signals.daySource}) · Services:{' '}
                      {selectedTrace.guardrails.signals.affectedServices.join(', ') || 'none'} ·
                      On-call sign-off:{' '}
                      {selectedTrace.guardrails.signals.hasOnCallSignOff ? 'Yes' : 'No'}
                    </CardDescription>
                    <CardAction>
                      <AnimatedBadge
                        status={
                          selectedTrace.guardrails.outputAudit.repaired
                            ? 'warning'
                            : 'success'
                        }
                        size="sm"
                      >
                        {selectedTrace.guardrails.outputAudit.repaired
                          ? 'Output Audit Repaired'
                          : 'Output Audit Passed'}
                      </AnimatedBadge>
                    </CardAction>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="rounded-xl border border-border bg-muted/40 p-3.5">
                      <div className="mb-1 flex items-center gap-2 text-xs font-medium text-muted-foreground">
                        <Clock className="size-3.5" />
                        {selectedTrace.actor} asked:
                      </div>
                      <p className="text-sm">{selectedTrace.question}</p>
                    </div>

                    <div className="rounded-xl border border-border bg-card p-4">
                      <div className="mb-2 flex items-center justify-between text-xs font-medium text-muted-foreground">
                        <span className="flex items-center gap-1.5">
                          <ShieldAlert className="size-3.5 text-primary" />
                          Recon returned ({selectedTrace.llm.model}):
                        </span>
                        <span>{selectedTrace.llm.durationMs}ms</span>
                      </div>
                      <ReconMarkdown content={selectedTrace.response} />
                    </div>

                    {/* Multi-turn follow-up bar */}
                    {selectedTrace.behaviour.checkpoints.length > 0 && (
                      <form onSubmit={handleFollowUp} className="space-y-2 border-t border-border pt-3">
                        <label className="block text-xs font-medium text-muted-foreground">
                          Continue {selectedTrace.actor}’s thinking loop (Turn{' '}
                          {selectedTrace.behaviour.turnNumber + 1} in{' '}
                          <code className="font-mono">{selectedTrace.sessionId}</code>):
                        </label>
                        <div className="flex gap-2">
                          <input
                            value={followUpDraft}
                            onChange={(e) => setFollowUpDraft(e.target.value)}
                            className="flex-1 rounded-xl border border-input bg-background px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-ring"
                            placeholder="Reply with urgency, blast radius, rollback plan, or defer to Monday..."
                          />
                          <Button
                            type="submit"
                            size="sm"
                            disabled={consultMutation.isPending}
                          >
                            <Send className="size-3.5" />
                            Reply
                          </Button>
                        </div>
                      </form>
                    )}
                  </CardContent>
                </Card>

                {/* Grid: Checkpoints + Citations */}
                <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                  <Card size="compact" className="min-w-0">
                    <CardHeader>
                      <CardTitle as="h3" className="flex items-center gap-2 text-sm">
                        <GitBranch className="size-4 text-primary" />
                        Behaviour: Thinking Checkpoints
                      </CardTitle>
                      <CardDescription className="text-xs">
                        {selectedTrace.behaviour.unlockCondition}
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-2.5">
                      {selectedTrace.behaviour.checkpoints.length === 0 ? (
                        <p className="text-xs text-muted-foreground">
                          No blocking release checkpoints required for this request.
                        </p>
                      ) : (
                        selectedTrace.behaviour.checkpoints.map((cp) => (
                          <div
                            key={cp.id}
                            className="rounded-xl border border-border bg-muted/30 p-3"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-medium">{cp.label}</span>
                              <AnimatedBadge
                                status={
                                  cp.status === 'addressed'
                                    ? 'success'
                                    : cp.status === 'not_required'
                                      ? 'neutral'
                                      : 'warning'
                                }
                                size="sm"
                              >
                                {cp.status}
                              </AnimatedBadge>
                            </div>
                            <p className="mt-1 text-xs text-muted-foreground">
                              {cp.evidence || cp.question}
                            </p>
                          </div>
                        ))
                      )}

                      {needsOnCallApproval && (
                        <div className="pt-1">
                          <ApprovalCard
                            title="On-Call Sign-Off Gate (#eng-oncall)"
                            description="Simulated Priya Nair approval: once Maya explains urgency, blast radius, and rollback in #eng-oncall, Priya can ACK here."
                            approveLabel="Record Priya Nair ACK"
                            status={signOffMutation.isPending ? 'submitting' : 'pending'}
                            onApprove={() =>
                              signOffMutation.mutate({
                                sessionId: selectedTrace.sessionId,
                                approver: 'Priya Nair',
                                rollbackPlan: 'Toggle BILLING_V2_KILLSWITCH or revert PR',
                              })
                            }
                          />
                        </div>
                      )}

                      {activeSession?.hasOnCallSignOff && (
                        <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-2.5 text-xs text-emerald-700">
                          <UserCheck className="size-4 shrink-0" />
                          <span>
                            On-call sign-off recorded by{' '}
                            <strong>{activeSession.signOffBy || 'Priya Nair'}</strong>
                          </span>
                        </div>
                      )}
                    </CardContent>
                  </Card>

                  <Card size="compact" className="min-w-0">
                    <CardHeader>
                      <CardTitle as="h3" className="flex items-center gap-2 text-sm">
                        <AlertTriangle className="size-4 text-primary" />
                        Guardrails: Triggered Rules & Pages
                      </CardTitle>
                      <CardDescription className="text-xs">
                        Deterministic rules + matched Northwind docs injected into the harness.
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      {selectedTrace.guardrails.violations.length === 0 ? (
                        <div className="flex items-center gap-2 rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3 text-xs text-emerald-700">
                          <CheckCircle2 className="size-4 shrink-0" />
                          No Northwind policy violations triggered.
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {selectedTrace.guardrails.violations.map((v) => (
                            <div
                              key={v.ruleId}
                              className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-xs"
                            >
                              <div className="flex items-center justify-between gap-2 font-medium">
                                <span>{v.ruleId}</span>
                                <span className="uppercase text-amber-700">
                                  {v.severity}
                                </span>
                              </div>
                              <p className="mt-1 text-foreground">{v.requirement}</p>
                              <p className="mt-1 text-muted-foreground">Why: {v.rationale}</p>
                            </div>
                          ))}
                        </div>
                      )}

                      {citationItems.length > 0 && (
                        <div className="pt-1">
                          <Citations
                            title={`Matched Northwind Pages (${citationItems.length})`}
                            citations={citationItems}
                            defaultOpen
                          />
                        </div>
                      )}
                    </CardContent>
                  </Card>
                </div>

                {/* Pipeline Trace */}
                <Card size="compact">
                  <CardHeader>
                    <CardTitle as="h3" className="text-sm">
                      Harness Pipeline Execution Trace
                    </CardTitle>
                    <CardDescription className="text-xs">
                      Every stage around Sarvam runs in code so behavior isn’t left to prompt luck.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <AgentActivity
                      items={activityItems}
                      status="complete"
                      defaultOpen
                      summary="5 harness stages completed"
                    />
                    <BouncyAccordion items={pipelineAccordionItems} />
                  </CardContent>
                </Card>
              </>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
