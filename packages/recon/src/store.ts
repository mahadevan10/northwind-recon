import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { getRepoRoot } from './env.js';
import type { ConsultTrace, SessionState } from './types.js';

interface StoreData {
  traces: ConsultTrace[];
  sessions: Record<string, SessionState>;
}

const EMPTY_STORE: StoreData = {
  traces: [],
  sessions: {},
};

export class ReconStore {
  private readonly storePath: string;
  private writeQueue: Promise<void> = Promise.resolve();

  constructor(storePath?: string) {
    const repoRoot = getRepoRoot();
    this.storePath =
      storePath || process.env.RECON_STORE_PATH || path.join(repoRoot, '.recon', 'store.json');
  }

  get path(): string {
    return this.storePath;
  }

  private async readFromDisk(): Promise<StoreData> {
    try {
      const raw = await fs.readFile(this.storePath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<StoreData>;
      return {
        traces: Array.isArray(parsed.traces) ? parsed.traces : [],
        sessions: parsed.sessions && typeof parsed.sessions === 'object' ? parsed.sessions : {},
      };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        return { traces: [], sessions: {} };
      }
      throw error;
    }
  }

  private async writeToDisk(data: StoreData): Promise<void> {
    const dir = path.dirname(this.storePath);
    await fs.mkdir(dir, { recursive: true });
    const tmpPath = `${this.storePath}.${crypto.randomUUID()}.tmp`;
    await fs.writeFile(tmpPath, JSON.stringify(data, null, 2), 'utf8');
    await fs.rename(tmpPath, this.storePath);
  }

  private enqueueWrite<T>(fn: (data: StoreData) => Promise<{ data: StoreData; result: T }>): Promise<T> {
    const run = this.writeQueue.then(async () => {
      const current = await this.readFromDisk();
      const { data, result } = await fn(current);
      await this.writeToDisk(data);
      return result;
    });

    this.writeQueue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  async listTraces(): Promise<ConsultTrace[]> {
    const data = await this.readFromDisk();
    return [...data.traces].reverse();
  }

  async getTrace(id: string): Promise<ConsultTrace | undefined> {
    const data = await this.readFromDisk();
    return data.traces.find((trace) => trace.id === id);
  }

  async getSession(sessionId: string): Promise<SessionState | undefined> {
    const data = await this.readFromDisk();
    return data.sessions[sessionId];
  }

  async listSessions(): Promise<SessionState[]> {
    const data = await this.readFromDisk();
    return Object.values(data.sessions).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async saveConsultation(trace: ConsultTrace, session: SessionState): Promise<void> {
    await this.enqueueWrite(async (data) => {
      const traces = [...data.traces, trace].slice(-100);
      const sessions = {
        ...data.sessions,
        [session.sessionId]: session,
      };
      return {
        data: { traces, sessions },
        result: undefined,
      };
    });
  }

  async recordSignOff(
    sessionId: string,
    signOffBy: string,
    rollbackPlan?: string,
  ): Promise<SessionState | undefined> {
    return this.enqueueWrite(async (data) => {
      const existing = data.sessions[sessionId];
      if (!existing) {
        return { data, result: undefined };
      }
      const updated: SessionState = {
        ...existing,
        updatedAt: new Date().toISOString(),
        hasOnCallSignOff: true,
        signOffBy,
        hasRollbackPlan: Boolean(rollbackPlan || existing.hasRollbackPlan),
        rollbackPlan: rollbackPlan || existing.rollbackPlan,
        checkpoints: existing.checkpoints.map((cp) => {
          if (cp.id === 'oncall_coordination') {
            return { ...cp, status: 'addressed', evidence: `Signed off by ${signOffBy}` };
          }
          if (cp.id === 'rollback_readiness' && rollbackPlan) {
            return { ...cp, status: 'addressed', evidence: rollbackPlan };
          }
          return cp;
        }),
      };
      return {
        data: {
          ...data,
          sessions: { ...data.sessions, [sessionId]: updated },
        },
        result: updated,
      };
    });
  }

  async clear(): Promise<void> {
    await this.enqueueWrite(async () => ({
      data: EMPTY_STORE,
      result: undefined,
    }));
  }
}
