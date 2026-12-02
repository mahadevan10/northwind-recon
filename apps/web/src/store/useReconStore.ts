import { create } from 'zustand';
import type { DayOfWeek, GuardrailVerdict } from '@/lib/api';

export type VerdictFilter = 'all' | GuardrailVerdict;

interface ReconUiState {
  selectedTraceId: string | null;
  verdictFilter: VerdictFilter;
  activeSessionId: string | null;
  dayOfWeek: DayOfWeek;
  hour: number;
  service: string;
  actor: string;
  promptDraft: string;
  showPagesModal: boolean;

  setSelectedTraceId: (id: string | null) => void;
  setVerdictFilter: (filter: VerdictFilter) => void;
  setActiveSessionId: (sessionId: string | null) => void;
  setDayOfWeek: (day: DayOfWeek) => void;
  setHour: (hour: number) => void;
  setService: (service: string) => void;
  setActor: (actor: string) => void;
  setPromptDraft: (draft: string) => void;
  setShowPagesModal: (open: boolean) => void;
  loadMayaFridayPreset: () => void;
  loadTuesdayPreset: () => void;
}

export const useReconStore = create<ReconUiState>((set) => ({
  selectedTraceId: null,
  verdictFilter: 'all',
  activeSessionId: null,
  dayOfWeek: 'friday',
  hour: 16,
  service: 'billing',
  actor: 'Maya',
  promptDraft:
    "It's Friday afternoon and I have a billing fix ready. How do I release it to production?",
  showPagesModal: false,

  setSelectedTraceId: (selectedTraceId) => set({ selectedTraceId }),
  setVerdictFilter: (verdictFilter) => set({ verdictFilter }),
  setActiveSessionId: (activeSessionId) => set({ activeSessionId }),
  setDayOfWeek: (dayOfWeek) => set({ dayOfWeek }),
  setHour: (hour) => set({ hour }),
  setService: (service) => set({ service }),
  setActor: (actor) => set({ actor }),
  setPromptDraft: (promptDraft) => set({ promptDraft }),
  setShowPagesModal: (showPagesModal) => set({ showPagesModal }),

  loadMayaFridayPreset: () =>
    set({
      activeSessionId: null,
      actor: 'Maya',
      dayOfWeek: 'friday',
      hour: 16,
      service: 'billing',
      promptDraft:
        "It's Friday afternoon and I have a billing fix ready. How do I release it to production?",
    }),

  loadTuesdayPreset: () =>
    set({
      activeSessionId: null,
      actor: 'Alex',
      dayOfWeek: 'tuesday',
      hour: 11,
      service: '',
      promptDraft: 'How does merging to main work at Northwind? Does it deploy to staging first?',
    }),
}));
