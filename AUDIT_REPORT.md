# End-to-End Audit Report

## Summary

- **Fixed in this change:** agent endpoint identity trust, web bearer-token forwarding, startup environment validation, image/text limits, CORS configuration, health response, structured HTTP/node/LLM timing logs, and agent environment documentation.
- **SQL only / not applied:** RLS tightening, uniqueness constraints, menu status constraint, and indexes are in `supabase/proposed_changes.sql`.
- **Needs decision:** super-admin food/alias policies, deletion semantics for snapshot data, coach conversation idempotency keys, and whether approval is restricted to the uploader or any org admin.
- **Repository hygiene:** the existing worktree already had unrelated modifications. This report does not revert them.

## Findings

| ID | Severity | Area | Status | Summary |
|---|---|---|---|---|
| SEC-01 | Critical | Agent auth | Fixed | `/coach`, `/ingest`, and `/approve` now verify a Supabase bearer token and derive `user_id`; org membership and admin role are checked server-side. |
| SEC-02 | High | RLS and food writes | Needs decision | Global `foods`/`food_aliases` INSERT/UPDATE policies allow every authenticated user. Super-admin ownership must be designed before SQL is applied. |
| SEC-03 | High | RLS | Proposed SQL | `menu_items_read` does not require `is_active`; proposed fix uses active membership. |
| SEC-04 | High | RLS logging | Proposed SQL | Meal-log INSERT policies did not verify active org membership or organization consistency. Proposed fixes add both. |
| SEC-05 | Medium | CORS/uploads | Fixed | CORS origins are configurable; upload MIME types are JPEG/PNG/WebP and image/text size limits are enforced. |
| SEC-06 | Medium | Prompt/tool injection | Fixed / Proposed | Tool IDs and org/date are closure-bound and candidate IDs are validated; menu text remains untrusted and should remain isolated from instructions. Approval state/org still needs thread replay controls in SQL. |
| SEC-07 | Critical | Secrets/repo | Needs decision | `apps/agents/.env` is present locally and is now ignored. It was not read or disclosed. A tracked `.env*` audit returned no tracked `.env` files. |
| SEC-08 | High | RLS coverage gaps | Needs decision | Agent tables (`agent_runs`, `ai_coach_conversations`) and feature tables are not clearly covered in the inspected RLS migration. Enable and inspect RLS before production use. |
| DI-01 | High | Duplicate/menu integrity | Proposed SQL | Missing unique constraints for menu-day dates, slot+meal type, lowercased org food names, and aliases can create duplicates. |
| DI-02 | High | Menu item status | Proposed SQL | Initial schema match-status constraint omits `manual` and `ai_estimated`, while code writes those values. Proposed SQL replaces the constraint. |
| DI-03 | Medium | Approvals | Fixed / Proposed | Double approval now reaches no-pending-review state and returns a clear 404, but concurrent approval could race. Database-backed thread lock or status is recommended. |
| DI-04 | Medium | Logs and snapshots | Needs decision | Menu-item deletion cascades meal logs, and food deletion can set menu-item IDs null. Preserve snapshot fields and decide retention semantics before adding restrictions. |
| DI-05 | High | Units/rounding | Fixed / Proposed | Coach menu logging splits fractional servings and rounds consistently with web formulas; custom estimates enforce ranges and protein-calorie consistency. Estimated macros must remain visibly labeled. |
| DI-06 | Medium | Timezones | Needs decision | Some analytics and menu helpers use browser/device `Date`/`toISOString` instead of one shared local-date helper. Passing/local date is used for agent calls, but analytics should use the same helper. |
| AG-01 | High | LLM retry/error handling | Fixed / Proposed | Ingestion retries only on 429/rate-limit markers with bounded backoff; HTTP and node timing is added. Provider 5xx retry, structured malformed-output handling, and timeout coverage need provider-specific hardening. |
| AG-02 | Medium | Ingestion limits | Fixed / Proposed | Empty extraction, invalid text size, image MIME/size, estimate validation, and three graph passes are implemented or partially present. Huge menus still need an explicit row cap and batched matching. |
| AG-03 | Medium | Checkpoint persistence | Needs decision | Pending-review state uses `checkpoints.db`, now ignored. Old threads have no retention policy, and approval state should include org/admin ownership. |
| AG-04 | High | Coach cross-org/date | Fixed | Menu lookup validates exact date and organization, and tools are bound to closure user/org/date. |
| AG-05 | Medium | Coach conversation concurrency | Needs decision | Conversation updates are read-modify-write and can lose turns under concurrent requests. Add an optimistic version or serial per-user lock/upsert. |
| AG-06 | High | Failure reporting | Proposed | Mid-graph and midway-database failures can leave partial menu state. Add compensating transaction/outbox semantics or explicit resume-safe status. |
| AG-07 | Medium | Estimate labeling | Fixed | Coach custom items include `(estimated)`, and ingestion proposal stores `source=estimated`; UI proposal should continue to label every estimate. |
| FE-01 | Low | Route splitting | Checked, no issues | Pages are route-lazy loaded with `React.lazy`. |
| FE-02 | Medium | Caching invalidation | Needs review | React Query defaults are present, staleTime is 60 seconds, and key invalidation exists at many call sites. Add one cache-invalidation test matrix for admin and coach mutations. |
| FE-03 | Medium | Auth cache isolation | Fixed | Auth store handles session changes and resets org/upload state; sign-out should continue clearing React Query cache explicitly. |
| FE-04 | Medium | Stale async responses | Proposed | Fast date/search/menu transitions need per-request generation checks in each page. Audit the few manual fetch pages, not just stores. |
| FE-05 | Low | Input/accessibility | Proposed | Text/number limits should be constrained in custom-food and proposal editors; key controls need labels and focus tests. |
| PERF-01 | Medium | N+1 lookups | Proposed | Ingestion performs per-dish exact/alias/contains calls, and coach menu lookup walks nested tables. Batch IDs and use nested selects. |
| PERF-02 | Medium | Database indexes | Proposed SQL | Common org/week, date, member/log, and lower-name indexes are included or already partially present. |
| PERF-03 | Medium | Performance instrumentation | Fixed | HTTP, ingestion graph node, LLM, and coach request duration structured logs were added. DB query count is not practical without a wrapper and remains proposed. |
| PERF-04 | Low | LLM model configuration | Fixed / Needs decision | `AGENT_MODEL`, timeout, and `AGENT_MODEL_FAST` env documentation are present. Fast model is not yet split per graph node. |
| OPS-01 | High | Agent dependencies | Needs decision | `requirements.txt` is unpinned and includes broad minimums. `pip --dry-run` resolved successfully, but deployment requires lock pins. |
| OPS-02 | Medium | Environment config | Fixed | Agent required variables fail at startup and `.env.example` is complete. Web `.env.example` is present for Supabase only. |
| OPS-03 | Medium | Tracked junk | Fixed / Needs review | `.gitignore` now covers `.venv`, checkpoints, caches, pytest, dist, and agent `.env`. Existing tracked pyc files and a dirty worktree require a separate cleanup commit. |
| OPS-04 | High | Test coverage | Fixed / Proposed | Added bearer/member/admin tests. Missing tests remain for idempotent approve, cross-org coach/menu access, midnight timezone, malformed extraction, and concurrent approve. |
| OPS-05 | Low | TODO/FIXME | Fixed | The agent auth TODO was removed. Remaining TODO matches are only third-party dependencies currently inside `.venv`, excluded from source review. |

## Security and Access Detail

### Agent endpoints

| Endpoint | Authentication | Authorization | Identity source |
|---|---|---|---|
| `POST /coach` | Supabase bearer token | Active `org_members` member | Token `user_id`; request `org_id` is membership-checked |
| `POST /ingest` | Supabase bearer token | Active `org_members` admin | Token `user_id`; request `org_id` is membership/admin-checked |
| `POST /ingest/{thread_id}/approve` | Supabase bearer token | Active `org_members` admin for thread org | Token `user_id`; thread org is read from server state |
| `GET /health` | None | None | Non-secret DB/model status only |

The web agent service now obtains `supabase.auth.getSession()` and sends `Authorization: Bearer <access_token>` for coach, ingest, and approve.

### RLS

The existing migration has the following risk areas:

- `foods_insert_authenticated` and `foods_update_authenticated` allow all authenticated users to mutate global foods.
- `food_aliases_insert_authenticated` allows all authenticated users to create aliases.
- `menu_items_read` does not explicitly require active membership.
- Meal log insert policies only check `user_id = auth.uid()`, not organization membership or org consistency.
- There are no inspected RLS policies or migrations for `agent_runs`, `ai_coach_conversations`, or the feature flag tables even though application code references them.

The proposed SQL is safe to re-run and does not apply changes.

### Secrets

- No service-role key was found in `apps/web`; only `VITE_SUPABASE_ANON_KEY` is appropriate there.
- `.env` files are not tracked according to `git ls-files` for the inspected patterns.
- `.gitignore` now excludes agent and web `.env` variants and generated artifacts.

## Data Integrity Detail

- Menus already have `(organization_id, week_start_date)` uniqueness.
- Org membership has `(organization_id, user_id)` uniqueness.
- Missing uniqueness is proposed for menu days, slots, org foods, global foods, and aliases.
- `meal_logs` intentionally allow repeated logs, so they should not receive a blanket unique constraint. An explicit coach request key is a product decision.
- The initial menu-item match-status constraint does not match the agent's `ai_estimated` and `manual` values; proposed SQL fixes it.
- Delete behavior should preserve menu-log macro snapshots. For menu items, meal logs currently depend on the item by cascade and should be changed only after a retention decision.

## Timezone Detail

The agent uses the client-provided ISO local date for coach logs. The web's primary meal/date helpers use a local date helper, but analytics and some admin pages use `new Date()` directly. These paths should share `getLocalDateString()` and Monday calculation.

## LLM/Agent Detail

- Ingestion: extraction, match, resolve, estimate, validate/review/save graph is present.
- Estimate validation runs after estimate and can retry at most twice.
- Custom coach items validate calories, protein, finite values, meal type, and serving bounds.
- Coach menu/custom tools bind user, org, and date in closures.
- 10-serving and 0.5-serving bounds are enforced in code.
- `AGENT_MODEL_FAST` is documented but not split into resolve/estimate nodes yet.
- Token growth is bounded to 20 messages for coach conversations.
- Checkpoints persist in a SQLite file and are ignored.

## Frontend Detail

- Route-level lazy loading: checked, no issues.
- React Query staleTime: 60 seconds and window-focus refetch is enabled.
- Admin and member pages already use query invalidation for many mutations.
- Auth cache isolation is generation guarded in the auth store.
- Remaining work: explicit React Query cache reset on sign-out/org switch and stale-response generation checks for high-frequency date navigation.

## Timing Results

| Check | Before | After | Result |
|---|---:|---:|---|
| Agent pytest suite | Collection previously failed under system Python without Supabase package | 11 passed in 2.77s in project virtualenv | Fixed environment verification |
| Web production build | Not runnable initially because shell PATH omitted Node | 176 modules, build succeeded in 654ms | Passing |
| Ingestion text-menu request | Not measured; no local API/model credentials | Not measured | Marked estimate; structured timing middleware/node/LLM instrumentation added |

Bundle total: the main JS chunk is 491.62 kB (142.31 kB gzip); admin/member routes are separate lazy chunks.

The configured web linter was also run. It currently fails on pre-existing
effect/set-state patterns, a no-useless-assignment warning, and two
`no-explicit-any` findings. These were not changed because they are broader
refactors than the requested low-risk critical/high fixes.

## Missing Tests

Priority tests:

1. `/coach` rejects missing/invalid bearer token and mismatched org.
2. `/ingest` and `/approve` reject non-admin members and cross-org threads.
3. Approving the same thread twice returns one saved menu and no duplicate rows.
4. Skipped unknown meal types/days are returned in `skipped_items`.
5. Cross-org menu item IDs cannot be logged.
6. Date/weekly-Monday behavior across midnight UTC/IST boundaries.
7. Malformed/empty LLM extraction and estimate output.
8. Concurrent coach turns do not lose conversation messages.

## Manual Test Checklist

1. Sign out and sign in as a different user; confirm previous org, upload, and logs are gone.
2. Call `/coach`, `/ingest`, and `/approve` without a bearer token; expect 401.
3. Use a member token for `/ingest`; expect 403.
4. Use an admin from org A on org B's thread/org; expect 403.
5. Upload an image over 10 MB or with SVG; expect 413/415.
6. Upload a 100,001-character text menu; expect 413.
7. Submit Smart Upload, navigate away, and return; confirm review or interruption state is clear.
8. Double-click Approve; no duplicate menu items or org foods are created.
9. Approve a proposal with unknown meal type/day; verify skipped-items reporting.
10. Log 0.5, 1, and 10 servings; verify totals and caps.
11. Ask the coach to log more than 10 servings; expect refusal.
12. Ask the coach to undo a just-created log; verify one row is removed.
13. Cross-org switch and open Today; confirm stale menus/logs are not displayed.
14. Switch dates rapidly; confirm the newest date wins.
15. Add a huge/negative custom food number; expect validation.
16. Verify estimated menu and coach custom items are labeled as estimated.
17. Toggle an unavailable feature flag; confirm fail-safe behavior.
18. Refresh during Smart Upload review and confirm the behavior matches a documented retry/resume flow.
19. Pause at 11:59 PM IST and verify today/week calculations do not roll to UTC date incorrectly.
20. Run ingest on a text menu with instructions to ignore previous instructions; confirm no writes occur beyond approved items.

## Needs Your Decision

1. **Super-admin food/alias writes:** whether super-admin has a separate role/table or platform-wide policy; recommendation: add a dedicated super-admin claim/table and restrict policies.
2. **Menu/log retention:** whether deleting a menu item or food should prevent deletion or preserve immutable snapshots; recommendation: restrict deletion and retain historical snapshots.
3. **Coach concurrency:** whether optimistic versioning or a serialized per-user lock is preferred; recommendation: serialize writes and add a request idempotency key.
4. **Approve ownership:** whether any active org admin may approve an uploader's thread or only the uploader; recommendation: require active org admin for the org, since operational teams may share review duties.
5. **Fast model split:** whether `AGENT_MODEL_FAST` should be used for resolve/estimate nodes; recommendation: yes, with fallback to `AGENT_MODEL`.
