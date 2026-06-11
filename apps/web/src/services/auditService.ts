import { supabase } from '@/services/supabase';
import type { Json, Tables, TablesInsert } from '@/types/database';

export type AuditLog = Tables<'audit_logs'>;

export interface AuditLogEntry extends AuditLog {
  /** Resolved from user_profiles; null if the actor has no profile/name. */
  actorName: string | null;
}

export interface LogActionParams {
  action: string;
  orgId?: string;
  /**
   * Optional. If omitted, the current user is resolved via supabase.auth.getUser().
   * Kept for backward compatibility with existing callers that pass it explicitly.
   */
  actorUserId?: string;
  targetTable?: string;
  targetId?: string;
  metadata?: Record<string, unknown>;
}

export interface AuditLogFilters {
  from?: string;
  to?: string;
  action?: string;
}

/**
 * Records an audit entry. This is best-effort and MUST NEVER THROW — it's called
 * from inside other services, and an audit failure should not break the action
 * that triggered it. On any failure it logs to console.warn and returns.
 */
export async function logAction(params: LogActionParams): Promise<void> {
  try {
    let actorUserId = params.actorUserId;
    if (!actorUserId) {
      const { data } = await supabase.auth.getUser();
      actorUserId = data.user?.id;
    }
    if (!actorUserId) return; // no authenticated user — nothing to attribute

    const payload = {
      action: params.action,
      organization_id: params.orgId ?? null,
      actor_user_id: actorUserId,
      target_table: params.targetTable ?? null,
      target_id: params.targetId ?? null,
      metadata: (params.metadata ?? null) as Json,
    } as TablesInsert<'audit_logs'>;

    const { error } = await supabase.from('audit_logs').insert(payload);
    if (error) console.warn(`[auditService] logAction failed: ${error.message}`);
  } catch (e) {
    console.warn('[auditService] logAction error:', e);
  }
}

/** Expand a date-only string to cover the whole day; pass through full timestamps. */
function startOfDay(d: string): string {
  return /^\d{4}-\d{2}-\d{2}$/.test(d) ? `${d}T00:00:00` : d;
}
function endOfDay(d: string): string {
  return /^\d{4}-\d{2}-\d{2}$/.test(d) ? `${d}T23:59:59.999` : d;
}

/**
 * Returns up to 200 most-recent audit entries for an org, newest first,
 * with the actor's full_name resolved. Optional date-range / action filters.
 */
export async function getOrgAuditLog(
  orgId: string,
  filters?: AuditLogFilters,
): Promise<AuditLogEntry[]> {
  let query = supabase.from('audit_logs').select('*').eq('organization_id', orgId);

  if (filters?.from) query = query.gte('created_at', startOfDay(filters.from));
  if (filters?.to) query = query.lte('created_at', endOfDay(filters.to));
  if (filters?.action) query = query.ilike('action', `%${filters.action}%`);

  query = query.order('created_at', { ascending: false }).limit(200);

  const { data, error } = await query;
  if (error) throw new Error(`[auditService] getOrgAuditLog: ${error.message}`);

  const rows = data ?? [];
  if (rows.length === 0) return [];

  // Resolve actor names with a second query (no FK embed — Relationships: []).
  const actorIds = [...new Set(rows.map((r) => r.actor_user_id).filter(Boolean))] as string[];
  const nameById = new Map<string, string>();

  if (actorIds.length > 0) {
    const { data: profiles, error: pErr } = await supabase
      .from('user_profiles')
      .select('id, full_name')
      .in('id', actorIds);
    // Names are enrichment — a failure here shouldn't drop the whole log.
    if (pErr) console.warn(`[auditService] actor name lookup failed: ${pErr.message}`);
    for (const p of profiles ?? []) nameById.set(p.id, p.full_name);
  }

  return rows.map((r) => ({
    ...r,
    actorName: r.actor_user_id ? (nameById.get(r.actor_user_id) ?? null) : null,
  }));
}