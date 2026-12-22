import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import {
  AgentServiceError,
  approveIngestedMenu,
  ingestMenu,
  type AgentProposalItem,
  type ApprovalResult,
} from '@/services/agentService';
import { queryClient } from '@/services/queryClient';
import { getLocalDateString, getWeekStartDate } from '@/utils/date';
import useAuthStore from '@/stores/authStore';
import { useOrgStore } from '@/stores/orgStore';

export type EditableProposalItem = AgentProposalItem & { rowId: string };
export type UploadStatus = 'idle' | 'uploading' | 'review' | 'saving' | 'done' | 'error';

let jobGeneration = 0;

type UploadJobState = {
  status: UploadStatus;
  threadId: string | null;
  proposal: EditableProposalItem[];
  weekStart: string;
  text: string;
  imageFileName: string;
  imageFile: File | null;
  result: ApprovalResult | null;
  error: string | null;
  userId: string | null;
  uploadInterrupted: boolean;
  setWeekStart: (value: string) => void;
  setText: (value: string) => void;
  setImageFile: (value: File | null) => void;
  updateProposal: (update: (items: EditableProposalItem[]) => EditableProposalItem[]) => void;
  submitUpload: () => Promise<void>;
  approve: () => Promise<void>;
  setUploadInterrupted: (value: boolean) => void;
  reset: () => void;
};

function initialState() {
  return {
    status: 'idle' as const,
    threadId: null,
    proposal: [],
    weekStart: getLocalDateString(getWeekStartDate(new Date())),
    text: '',
    imageFileName: '',
    imageFile: null,
    result: null,
    error: null,
    userId: null,
    uploadInterrupted: false,
  };
}

function getErrorMessage(error: unknown): string {
  if (error instanceof AgentServiceError && error.status === 429) {
    return 'AI is busy, try again in a minute';
  }
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

function toProposalItem(row: EditableProposalItem): AgentProposalItem {
  return {
    day: row.day,
    meal_type: row.meal_type,
    food: row.food,
    calories: row.calories,
    protein: row.protein,
    carbs: row.carbs,
    fats: row.fats,
    serving_label: row.serving_label,
    diet_type: row.diet_type,
    source: row.source,
    food_id: row.food_id,
    confidence: row.confidence,
    issue: row.issue,
  };
}

const useUploadJobStore = create<UploadJobState>()(
  persist(
    (set, get) => ({
      ...initialState(),
      setWeekStart: (weekStart) => set({ weekStart }),
      setText: (text) => set({ text }),
      setImageFile: (imageFile) =>
        set({ imageFile, imageFileName: imageFile?.name ?? '' }),
      updateProposal: (update) => set((state) => ({ proposal: update(state.proposal) })),
      setUploadInterrupted: (uploadInterrupted) => set({ uploadInterrupted }),
      submitUpload: async () => {
        const state = get();
        const orgId = useOrgStore.getState().activeOrg?.id;
        const userId = useAuthStore.getState().user?.id;
        if (state.status === 'saving' || (state.status === 'uploading' && !state.uploadInterrupted)) {
          return;
        }
        if (!orgId || !userId) {
          set({
            status: 'error',
            error: 'Your organization or user session is unavailable.',
            uploadInterrupted: false,
          });
          return;
        }
        if (!state.text.trim() && !state.imageFile) {
          set({
            status: 'error',
            error: state.imageFileName
              ? 'Upload interrupted, please reselect the image and resubmit.'
              : 'Paste menu text or upload an image.',
            uploadInterrupted: false,
          });
          return;
        }

        const generation = ++jobGeneration;
        set({
          status: 'uploading',
          threadId: null,
          proposal: [],
          result: null,
          error: null,
          userId,
          uploadInterrupted: false,
        });
        try {
          const response = await ingestMenu({
            orgId,
            weekStart: state.weekStart,
            text: state.text,
            image: state.imageFile ?? undefined,
          });
          if (generation !== jobGeneration) return;
          set({
            status: 'review',
            threadId: response.thread_id,
            proposal: response.proposal.map((item, index) => ({
              ...item,
              rowId: `${index}-${item.food}`,
            })),
          });
        } catch (error) {
          if (generation === jobGeneration) {
            set({ status: 'error', error: getErrorMessage(error) });
          }
        }
      },
      approve: async () => {
        const { status, threadId, proposal } = get();
        if ((status !== 'review' && status !== 'error') || !threadId) return;
        const orgId = useOrgStore.getState().activeOrg?.id;
        if (!orgId) {
          set({
            status: 'error',
            error: 'Your organization is unavailable.',
          });
          return;
        }
        const generation = jobGeneration;

        set({ status: 'saving', error: null });
        try {
          const result = await approveIngestedMenu(
            threadId,
            proposal.map(toProposalItem),
          );
          if (generation !== jobGeneration) return;
          await Promise.all([
            queryClient.invalidateQueries({ queryKey: ['menu', orgId] }),
            queryClient.invalidateQueries({ queryKey: ['adminMenu', orgId] }),
          ]);
          if (generation === jobGeneration) set({ status: 'done', result });
        } catch (error) {
          if (generation === jobGeneration) {
            set({ status: 'error', error: getErrorMessage(error) });
          }
        }
      },
      reset: () => {
        jobGeneration += 1;
        set(initialState());
      },
    }),
    {
      name: 'upload-job',
      storage: createJSONStorage(() => sessionStorage),
      partialize: (state) => ({
        status: state.status,
        threadId: state.threadId,
        proposal: state.proposal,
        weekStart: state.weekStart,
        text: state.text,
        imageFileName: state.imageFileName,
        result: state.result,
        error: state.error,
        userId: state.userId,
      }),
      onRehydrateStorage: () => (state) => {
        if (state?.status === 'uploading') state.setUploadInterrupted(true);
      },
    },
  ),
);

export default useUploadJobStore;
