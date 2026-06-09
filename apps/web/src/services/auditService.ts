
/**
 * auditService.ts
 *
 * Lightweight audit logging. `logAction` is intentionally fire-and-forget:
 * it never throws, so a logging failure can't break the operation that
 * triggered it (org create/join, food create, menu edits, etc.).
 *
 * Assumes an `audit_logs` table:
 *   audit_logs(id, organization_id, actor_user_id, action, target_table,
 *              target_id, metadata, created_at)
 */

import { supabase } from '@/services/supabase';
import type { Json } from '@/types/database';

export type AuditEntry = {
  action: string;
  orgId: string;
  actorUserId: string;
  targetId?: string;
  metadata?: Json;
};

export async function logAction(entry: AuditEntry): Promise<void> {
  try {
    const { error } = await supabase.from('audit_logs').insert({
      action: entry.action,
      organization_id: entry.orgId,
      actor_user_id: entry.actorUserId,
      target_id: entry.targetId ?? null,
      metadata: entry.metadata ?? null,
    });
    if (error) {
      console.warn(`[auditService] logAction("${entry.action}") failed:`, error.message);
    }
  } catch (err) {
    console.warn(`[auditService] logAction("${entry.action}") threw:`, err);
  }
}