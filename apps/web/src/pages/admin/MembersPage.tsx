import { useCallback, useEffect, useState } from 'react';

import useAuthStore from '@/stores/authStore';
import { useOrgStore } from '@/stores/orgStore';
import { getOrgMembers, removeMember } from '@/services/orgService';
import { getActiveMembers } from '@/services/analyticsService';

// Inferred straight from orgService so it always matches the real return shape.
type MemberRow = Awaited<ReturnType<typeof getOrgMembers>>[number];

function formatJoinDate(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export default function MembersPage() {
  const orgId = useOrgStore((s) => s.activeOrg?.id);
  const orgName = useOrgStore((s) => s.activeOrg?.name);
  const orgCode = useOrgStore((s) => s.activeOrg?.org_code);
  const adminUserId = useAuthStore((s) => s.user?.id);

  const [members, setMembers] = useState<MemberRow[]>([]);
  const [activeCount, setActiveCount] = useState<number | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [copied, setCopied] = useState(false);
  const [removeTarget, setRemoveTarget] = useState<{ userId: string; name: string } | null>(null);
  const [removing, setRemoving] = useState(false);

  const load = useCallback(async () => {
    if (!orgId) return;
    setIsLoading(true);
    setError(null);
    try {
      const [rows, active] = await Promise.all([getOrgMembers(orgId), getActiveMembers(orgId)]);
      setMembers(rows);
      setActiveCount(active);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load members.');
    } finally {
      setIsLoading(false);
    }
  }, [orgId]);

  useEffect(() => {
    load();
  }, [load]);

  async function handleCopy() {
    if (!orgCode) return;
    try {
      await navigator.clipboard.writeText(orgCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard can be blocked (insecure context / permissions) — ignore.
    }
  }

  async function handleConfirmRemove() {
    if (!removeTarget || !orgId || !adminUserId) return;
    setRemoving(true);
    try {
      await removeMember(removeTarget.userId, orgId, adminUserId);
      setRemoveTarget(null);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to remove member.');
      setRemoveTarget(null);
    } finally {
      setRemoving(false);
    }
  }

  return (
    <div className="mx-auto min-h-screen max-w-4xl px-4 pb-16 pt-6 text-[#1A1A1A]">
      <h1 className="mb-5 text-xl font-semibold">Members</h1>

      {/* Stats */}
      <div className="mb-4 grid grid-cols-2 gap-3 sm:max-w-md">
        <div className="rounded-xl border border-[#E8EDE8] bg-white p-3">
          <p className="text-[11px] uppercase tracking-wide text-[#7A857A]">Total members</p>
          <p className="mt-1 text-2xl font-semibold leading-none">{members.length}</p>
        </div>
        <div className="rounded-xl border border-[#E8EDE8] bg-white p-3">
          <p className="text-[11px] uppercase tracking-wide text-[#7A857A]">Active (7d)</p>
          <p className="mt-1 text-2xl font-semibold leading-none">{activeCount ?? '—'}</p>
          <p className="mt-1 text-[11px] text-[#7A857A]">logged in last 7 days</p>
        </div>
      </div>

      {/* Join code */}
      {orgCode && (
        <div className="mb-6 flex flex-wrap items-center gap-3 rounded-xl border border-[#E8EDE8] bg-white px-4 py-3">
          <span className="text-sm text-[#555555]">Your join code:</span>
          <span className="rounded-md bg-white px-2.5 py-1 font-mono text-base font-semibold tracking-wider text-[#3A7D52]">
            {orgCode}
          </span>
          <button
            type="button"
            onClick={handleCopy}
            className="ml-auto rounded-md border border-[#E8EDE8] px-3 py-1.5 text-sm font-medium text-[#1A1A1A] transition hover:bg-white"
          >
            {copied ? 'Copied!' : 'Copy'}
          </button>
        </div>
      )}

      {error && (
        <div className="mb-4 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2.5 text-sm text-red-300">
          {error}
        </div>
      )}

      {/* Members table */}
      <div className="overflow-x-auto rounded-xl border border-[#E8EDE8]">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="bg-white text-xs uppercase tracking-wide text-[#7A857A]">
            <tr>
              <th className="px-3 py-2.5 font-medium">Name</th>
              <th className="px-3 py-2.5 font-medium">Email</th>
              <th className="px-3 py-2.5 font-medium">Role</th>
              <th className="px-3 py-2.5 font-medium">Joined</th>
              <th className="px-3 py-2.5 font-medium">Status</th>
              <th className="px-3 py-2.5 font-medium" />
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E8EDE8]">
            {isLoading ? (
              <SkeletonRows />
            ) : members.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-3 py-12 text-center text-[#555555]">
                  No members yet. Share your join code to get started.
                </td>
              </tr>
            ) : (
              members.map(({ member, profile }) => {
                const name = profile?.full_name ?? 'Unknown';
                const isAdmin = member.role === 'admin';
                return (
                  <tr key={member.id} className="bg-white/40 hover:bg-[#F7F9F6]">
                    <td className="px-3 py-2.5 font-medium text-[#1A1A1A]">{name}</td>
                    <td className="px-3 py-2.5 text-[#7A857A]">—</td>
                    <td className="px-3 py-2.5">
                      <span
                        className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${
                          isAdmin
                            ? 'bg-[#EAF4EC] text-[#3A7D52]'
                            : 'bg-[#EAF4EC] text-[#555555]'
                        }`}
                      >
                        {member.role}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-[#555555]">
                      {formatJoinDate(member.joined_at)}
                    </td>
                    <td className="px-3 py-2.5">
                      <span className={member.is_active ? 'text-[#3A7D52]' : 'text-[#7A857A]'}>
                        {member.is_active ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      {/* Remove is only offered for members, never other admins. */}
                      {!isAdmin && (
                        <button
                          type="button"
                          onClick={() =>
                            setRemoveTarget({ userId: member.user_id, name })
                          }
                          className="rounded-md border border-red-500/40 px-2.5 py-1 text-xs font-medium text-red-300 transition hover:bg-red-500/15"
                        >
                          Remove
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Remove confirmation modal */}
      {removeTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4"
          onClick={() => !removing && setRemoveTarget(null)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-[#E8EDE8] bg-white p-5 text-[#1A1A1A] shadow-xl"
            onClick={(ev) => ev.stopPropagation()}
            role="dialog"
            aria-modal="true"
          >
            <h3 className="text-lg font-semibold">Remove member</h3>
            <p className="mt-2 text-sm text-[#555555]">
              Remove <span className="font-medium text-[#1A1A1A]">{removeTarget.name}</span> from{' '}
              <span className="font-medium text-[#1A1A1A]">{orgName ?? 'this organization'}</span>? This
              will revoke their access.
            </p>
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={handleConfirmRemove}
                disabled={removing}
                className="flex-1 rounded-lg bg-red-500 px-3 py-2.5 font-semibold text-[#1A1A1A] transition hover:bg-red-400 disabled:opacity-60"
              >
                {removing ? 'Removing…' : 'Remove'}
              </button>
              <button
                type="button"
                onClick={() => setRemoveTarget(null)}
                disabled={removing}
                className="rounded-lg border border-[#E8EDE8] px-3 py-2.5 font-medium text-[#555555] transition hover:bg-white disabled:opacity-60"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function SkeletonRows() {
  return (
    <>
      {[0, 1, 2, 3].map((i) => (
        <tr key={i} aria-hidden="true" className="bg-white/40">
          {[0, 1, 2, 3, 4, 5].map((j) => (
            <td key={j} className="px-3 py-3">
              <div className="h-4 animate-pulse rounded bg-white" />
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}