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
}

export interface CoachReply {
  reply: string;
}

export class AgentServiceError extends Error {
  public readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'AgentServiceError';
    this.status = status;
  }
}

function getAgentApiUrl(): string {
  const baseUrl = import.meta.env.VITE_AGENT_API_URL?.trim().replace(/\/+$/, '');
  if (!baseUrl) {
    throw new Error('VITE_AGENT_API_URL is not configured.');
  }
  return baseUrl;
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
  userId: string;
  weekStart: string;
  text: string;
  image?: File;
}): Promise<AgentProposal> {
  const formData = new FormData();
  formData.append('org_id', input.orgId);
  formData.append('user_id', input.userId);
  formData.append('week_start', input.weekStart);
  formData.append('text', input.text);
  if (input.image) formData.append('image', input.image);

  const response = await fetch(`${getAgentApiUrl()}/ingest`, {
    method: 'POST',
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
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items }),
    },
  );
  if (!response.ok) return throwResponseError(response);
  return (await response.json()) as ApprovalResult;
}

export async function sendCoachMessage(input: {
  userId: string;
  orgId: string;
  message: string;
}): Promise<CoachReply> {
  const response = await fetch(`${getAgentApiUrl()}/coach`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      user_id: input.userId,
      org_id: input.orgId,
      message: input.message,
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
  return { reply: body.reply };
}
