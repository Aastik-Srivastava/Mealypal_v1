import { getLocalDateString } from '@/utils/date';
import { supabase } from '@/services/supabase';

export type IngestSource = 'global' | 'local' | 'estimated';

export interface AgentProposalItem {
  day: string;
  meal_type: string;
  food: string;
  calories: number;
  protein: number;
  carbs: number;
  fats: number;
  serving_label: string | null;
  diet_type: string | null;
  source: IngestSource;
  food_id: string | null;
  confidence: number | null;
  issue: string | null;
}

export interface AgentProposal {
  thread_id: string;
  proposal: AgentProposalItem[];
}

export interface ApprovalResult {
  saved: number;
  skipped: number;
  skipped_items?: Array<{ food: string; reason: string }>;
}

export interface CoachReply {
  reply: string;
  logged: CoachLoggedItem[];
}

export interface CoachLoggedItem {
  kind: 'menu' | 'custom';
  name: string;
  calories: number;
  protein_g: number;
}

export class AgentServiceError extends Error {
  public readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'AgentServiceError';
    this.status = status;
  }
}

function isCoachLoggedItem(value: unknown): value is CoachLoggedItem {
  return (
    typeof value === 'object' &&
    value !== null &&
    'kind' in value &&
    (value.kind === 'menu' || value.kind === 'custom') &&
    'name' in value &&
    typeof value.name === 'string' &&
    'calories' in value &&
    typeof value.calories === 'number' &&
    'protein_g' in value &&
    typeof value.protein_g === 'number'
  );
}

function getAgentApiUrl(): string {
  const baseUrl = import.meta.env.VITE_AGENT_API_URL?.trim().replace(/\/+$/, '');
  if (!baseUrl) {
    throw new Error('VITE_AGENT_API_URL is not configured.');
  }
  return baseUrl;
}

async function getAuthorizationHeaders(
  contentType?: 'application/json',
): Promise<Record<string, string>> {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session?.access_token) {
    throw new AgentServiceError('Your session has expired. Please sign in again.', 401);
  }
  return {
    Authorization: `Bearer ${session.access_token}`,
    ...(contentType ? { 'Content-Type': contentType } : {}),
  };
}

async function throwResponseError(response: Response): Promise<never> {
  const responseText = await response.text();
  let message = responseText || response.statusText || 'Agent request failed.';

  if (responseText) {
    try {
      const body: unknown = JSON.parse(responseText);
      if (typeof body === 'string') {
        message = body;
      } else if (typeof body === 'object' && body !== null) {
        if ('detail' in body && typeof body.detail === 'string') {
          message = body.detail;
        } else if ('message' in body && typeof body.message === 'string') {
          message = body.message;
        } else if ('detail' in body && Array.isArray(body.detail)) {
          const firstIssue = body.detail.find(
            (issue: unknown): issue is { msg: string } =>
              typeof issue === 'object' &&
              issue !== null &&
              'msg' in issue &&
              typeof issue.msg === 'string',
          );
          if (firstIssue) message = firstIssue.msg;
        }
      }
    } catch {
      message = responseText;
    }
  }

  throw new AgentServiceError(message, response.status);
}

export async function ingestMenu(input: {
  orgId: string;
  weekStart: string;
  text: string;
  image?: File;
}): Promise<AgentProposal> {
  const formData = new FormData();
  formData.append('org_id', input.orgId);
  formData.append('week_start', input.weekStart);
  formData.append('text', input.text);
  if (input.image) formData.append('image', input.image);

  const response = await fetch(`${getAgentApiUrl()}/ingest`, {
    method: 'POST',
    headers: await getAuthorizationHeaders(),
    body: formData,
  });
  if (!response.ok) return throwResponseError(response);
  return (await response.json()) as AgentProposal;
}

export async function approveIngestedMenu(
  threadId: string,
  items: AgentProposalItem[],
): Promise<ApprovalResult> {
  const response = await fetch(
    `${getAgentApiUrl()}/ingest/${encodeURIComponent(threadId)}/approve`,
    {
      method: 'POST',
      headers: await getAuthorizationHeaders('application/json'),
      body: JSON.stringify({ items }),
    },
  );
  if (!response.ok) return throwResponseError(response);
  return (await response.json()) as ApprovalResult;
}

export async function sendCoachMessage(input: {
  orgId: string;
  message: string;
  localDate?: Date;
}): Promise<CoachReply> {
  const response = await fetch(`${getAgentApiUrl()}/coach`, {
    method: 'POST',
    headers: await getAuthorizationHeaders('application/json'),
    body: JSON.stringify({
      org_id: input.orgId,
      message: input.message,
      local_date: getLocalDateString(input.localDate),
    }),
  });
  if (!response.ok) return throwResponseError(response);

  const body: unknown = await response.json();
  if (
    typeof body !== 'object' ||
    body === null ||
    !('reply' in body) ||
    typeof body.reply !== 'string'
  ) {
    throw new Error('Coach returned an invalid response.');
  }
  const logged = 'logged' in body ? body.logged : [];
  if (!Array.isArray(logged) || !logged.every(isCoachLoggedItem)) {
    throw new Error('Coach returned an invalid response.');
  }
  return { reply: body.reply, logged };
}
