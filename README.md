<div align="center">

<img src="https://img.shields.io/badge/MealyPAL-Nutrition%20OS-22c55e?style=for-the-badge&logoColor=white" alt="MealyPAL" />

# MealyPAL

**Nutrition operating system for institutions.**  
Built for hostels, universities, PGs, sports academies, and corporate cafeterias.

[![React](https://img.shields.io/badge/React-18-61DAFB?style=flat-square&logo=react&logoColor=black)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.0-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Vite](https://img.shields.io/badge/Vite-5.0-646CFF?style=flat-square&logo=vite&logoColor=white)](https://vitejs.dev)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind-3.0-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)](https://tailwindcss.com)
[![Supabase](https://img.shields.io/badge/Supabase-PostgreSQL-3ECF8E?style=flat-square&logo=supabase&logoColor=white)](https://supabase.com)
[![Zustand](https://img.shields.io/badge/Zustand-State%20Management-orange?style=flat-square)](https://zustand-demo.pmnd.rs)
[![Deployed on Vercel](https://img.shields.io/badge/Deployed%20on-Vercel-000000?style=flat-square&logo=vercel&logoColor=white)](https://vercel.com)

[Live Demo](#demo) · [Features](#features) · [Architecture](#architecture) · [Getting Started](#getting-started) · [Database Schema](#database-schema)

</div>

---

## What is MealyPAL?

MealyPAL turns institutional mess management from a manual, opaque process into a data-driven nutrition system. Mess admins upload their weekly menu once; students tap what they ate; the platform does the rest — macro tracking, goal monitoring, participation analytics, and food waste intelligence.

> **Try the live demo** — join code `DEMO2025` at the signup screen.

---

## Features

### For Students
- **Today's Menu** — view the daily mess menu organized by meal slots (Breakfast, Lunch, Dinner)
- **One-tap Meal Logging** — tap a food item to log it; macros update in real time
- **Multiple Servings** — log the same item twice with a dedicated "+1 serving" flow
- **Custom Items** — add foods not on the menu with manual calorie/protein entry
- **Macro Rings** — live circular progress rings for Calories, Protein, Carbs, Fat vs personal targets
- **Day Navigation** — browse yesterday's and tomorrow's menus; logging locked to today only
- **Vegetarian Filter** — one-tap toggle to show only veg items (🟢/🟡/🔴 diet badges on every item)
- **Weekly Progress** — 7-day history with streaks, averages, and protein gap tracking
- **Smart Suggestions** — protein-gap recommendations that respect veg/eggitarian/non-veg preference
- **Personalized Goals** — BMR-based targets (Mifflin-St Jeor) adjusted for Bulk / Maintain / Cut

### For Mess Admins
- **Menu Builder** — manual day-by-day entry with intelligent food matching against a global Indian food database
- **CSV Bulk Upload** — upload a full week's menu in one file; food matching runs automatically, unmatched items flagged for manual resolution
- **Food Matching Engine** — exact match → alias match → contains match → manual entry fallback
- **Org-Local Food Database** — add institution-specific foods with custom macros
- **Mess Analytics Dashboard** — nutrition score, served vs logged macros, meal popularity, food waste indicators, weekly trends
- **Member Management** — view all members, remove access, share join code
- **Audit Log** — full history of every admin action with actor, timestamp, and metadata

### For Platform (Super Admin)
- **Global Food Database** — manage the master list of verified Indian foods (IFCT-sourced)
- **Food Aliases** — map alternate names (`chawal` → Rice, `sambhar` → Sambar)
- **Organization Overview** — read-only view of all institutions on the platform
- **Platform Analytics** — DAU, WAU, retention, feature adoption across all orgs

---

## Architecture

```
┌─────────────────────────────────────────────────────────┐
│                    Frontend (Vite + React)               │
│                                                          │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌────────┐  │
│  │  Member  │  │  Admin   │  │  Super   │  │  Auth  │  │
│  │  Pages   │  │  Pages   │  │  Admin   │  │  Pages │  │
│  └────┬─────┘  └────┬─────┘  └────┬─────┘  └───┬────┘  │
│       │              │              │             │       │
│  ┌────▼──────────────▼──────────────▼─────────────▼───┐  │
│  │                  Zustand Stores                     │  │
│  │  authStore · orgStore · menuStore · mealStore       │  │
│  │  featureFlagStore                                   │  │
│  └────────────────────────┬────────────────────────────┘  │
│                           │                              │
│  ┌────────────────────────▼────────────────────────────┐  │
│  │                   Services Layer                    │  │
│  │  authService · orgService · menuService             │  │
│  │  foodService · mealLogService · analyticsService    │  │
│  │  featureFlagService · auditService                  │  │
│  └────────────────────────┬────────────────────────────┘  │
└───────────────────────────┼──────────────────────────────┘
                            │ Supabase JS Client
┌───────────────────────────▼──────────────────────────────┐
│                    Supabase (Backend)                     │
│                                                          │
│  ┌─────────────┐  ┌──────────────┐  ┌────────────────┐  │
│  │  PostgreSQL  │  │  Row Level   │  │   Auth         │  │
│  │  14 tables  │  │  Security    │  │   (email)      │  │
│  └─────────────┘  └──────────────┘  └────────────────┘  │
└──────────────────────────────────────────────────────────┘
```

### Key Design Decisions

| Decision | Rationale |
|---|---|
| **Macro snapshots on menu items** | Food macros are copied at menu-build time, not looked up live. Historical logs stay accurate even if the global food DB changes. |
| **Security definer functions for RLS** | Nested-join RLS policies caused statement timeouts on bulk inserts. `is_org_admin()` and `is_slot_admin()` SECURITY DEFINER functions bypass recursive evaluation. |
| **Feature flag table, not hardcoded roles** | Supports any monetization model (free, freemium, institution-paid, student-paid) without code changes. Toggle everything via SQL. |
| **Local date strings, never `.toISOString()`** | Supabase runs UTC; users are in IST (UTC+5:30). All date-only fields use a `localDateString()` helper to avoid off-by-one day bugs after 10:30 PM IST. |
| **Promise.allSettled for bulk ops** | CSV processing continues even when individual rows fail. All results collected and surfaced to the admin. |

---

## Database Schema

14 core tables across 4 domains:

```
AUTH & USERS          ORGANIZATIONS         MENU SYSTEM           LOGGING
─────────────         ─────────────         ───────────           ───────
user_profiles         organizations         menus                 meal_logs
super_admins          org_members           menu_days             meal_log_custom_items
                      meal_type_configs     menu_slots
                                            menu_items

FOOD DATABASE         FEATURE FLAGS         RESERVED (future)
─────────────         ─────────────         ─────────────────
foods                 feature_flags         affiliate_products
org_foods             org_feature_overrides affiliate_click_events
food_aliases          user_feature_overrides ai_coach_conversations
audit_logs            org_plans
                      user_plans
                      plan_feature_map
```

### RLS Policy Pattern

Every org-scoped table uses security definer functions to avoid recursive policy evaluation:

```sql
CREATE OR REPLACE FUNCTION is_org_admin(check_org_id UUID)
RETURNS BOOLEAN LANGUAGE sql SECURITY DEFINER AS $$
  SELECT EXISTS (
    SELECT 1 FROM org_members
    WHERE organization_id = check_org_id
      AND user_id = auth.uid()
      AND role = 'admin'
      AND is_active = true
  );
$$;
```

---

## Food Matching Engine

When a food name is entered (manually or via CSV), the engine runs a 5-step waterfall:

```
Raw input → normalize (lowercase, trim, collapse spaces)
     │
     ▼
1. Exact match → global foods table
     │ miss
     ▼
2. Exact match → org_foods (org-scoped)
     │ miss
     ▼
3. Alias match → food_aliases ("chawal" → Rice)
     │ miss
     ▼
4. Contains match → global foods (ILIKE '%term%')
     │ miss
     ▼
5. Contains match → org_foods
     │ miss
     ▼
Manual entry → creates org_food → match_status: 'manual'
```

---

## Feature Flag System

MealyPAL uses a table-driven feature flag system. No monetization model is hardcoded.

**Resolution order** (highest → lowest priority):
1. User-level override (explicit grant/revoke)
2. Org-level override (org plan)
3. User plan default (via `plan_feature_map`)
4. Org plan default
5. `feature_flags.default_enabled` (global fallback)

Switch the entire platform between free/paid/freemium with two SQL queries:

```sql
-- Enable premium for everyone
UPDATE user_feature_overrides SET enabled = true WHERE feature_key = 'student.personalized_nutrition';

-- Restrict to paying users only
UPDATE user_feature_overrides SET enabled = false WHERE feature_key = 'student.personalized_nutrition';
```

---

## Mess Analytics

All metrics are computed over **active users only** (logged ≥1 item that day) to avoid skewing averages with zeros from inactive students.

| Metric | Formula |
|---|---|
| **Nutrition Score (0-100)** | Protein 35% + Consistency 20% + Diversity 20% + Participation 25% |
| **Served vs Logged Macros** | `menu_items` aggregate vs `meal_logs` aggregate — intentionally separate |
| **Meal Popularity** | logs referencing item ÷ active users on days item was served |
| **Waste Indicator** | participation rate < (org baseline − 25pp) AND served ≥ 5 times |

> Waste indicators are phrased as "lower logging participation detected" — never "food wasted" — to avoid false positives from low general app adoption.

---

## Getting Started

### Prerequisites
- Node.js 20+
- pnpm (`npm install -g pnpm`)
- A [Supabase](https://supabase.com) project

### Local Setup

```bash
# Clone
git clone https://github.com/yourusername/mealypal.git
cd mealypal/apps/web

# Install
pnpm install

# Environment
cp .env.example .env.local
```

`.env.local`:
```env
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your_anon_key_here
VITE_SUPER_ADMIN_EMAILS=your@email.com
```

### Database Setup

Run in Supabase SQL Editor in order:
1. `supabase/migrations/001_schema.sql`
2. `supabase/migrations/002_triggers.sql`
3. `supabase/migrations/003_rls.sql`
4. `supabase/seed.sql`

```bash
pnpm dev
# → http://localhost:5173
```

### Deploy to Vercel

1. Push to GitHub
2. Import in Vercel — root directory: `apps/web`
3. Add environment variables
4. Add Vercel URL to Supabase → Authentication → Redirect URLs

---

## Project Structure

```
mealypal/
└── apps/
    └── web/
        ├── src/
        │   ├── components/
        │   │   ├── charts/       # MacroRing, WeeklyProgressChart
        │   │   ├── food/         # FoodSearch, FoodForm, MatchCard, DietBadge
        │   │   ├── layout/       # Sidebar, Topbar, OrgSwitcher, AppLayout
        │   │   ├── menu/         # FoodItem, MealSlot, CustomFoodForm
        │   │   └── ui/           # Button, Card, Modal, Skeleton, ConfirmDialog
        │   ├── hooks/            # useAuth, useGoals, useFeatureFlag, useMealTypes
        │   ├── pages/
        │   │   ├── admin/        # MenuBuilder, Analytics, Members, AuditLog, Help
        │   │   ├── auth/         # Login, Signup, Onboarding, CreateOrg
        │   │   ├── member/       # Today, Progress, Goals, Help
        │   │   └── superadmin/   # Foods, Aliases, Organizations, Overview
        │   ├── services/         # All Supabase query functions
        │   ├── stores/           # Zustand stores
        │   ├── types/            # TypeScript + Supabase generated types
        │   └── utils/            # bmrCalculator, csvParser, foodMatcher, dietClassifier
        └── supabase/
            ├── migrations/
            └── seed.sql
```

---

## Macro Calculation

**Mifflin-St Jeor equation** with 1.45 moderate activity multiplier:

```
BMR (male)   = (10 × weight_kg) + (6.25 × height_cm) - (5 × age) + 5
BMR (female) = (10 × weight_kg) + (6.25 × height_cm) - (5 × age) - 161
TDEE         = BMR × 1.45

Calories:  Cut = TDEE-400 | Maintain = TDEE | Bulk = TDEE+350
Protein:   1.8g × bodyweight (kg)
Fat:       (calories × 25%) ÷ 9
Carbs:     remaining calories ÷ 4
```

---

## Roadmap

- [x] Menu builder with CSV bulk upload
- [x] 5-step food matching engine
- [x] Real-time macro tracking with optimistic UI
- [x] Feature flag system (any monetization model, zero code changes)
- [x] Mess analytics dashboard with nutrition score
- [x] Diet classification with vegetarian filter
- [x] Day navigation (yesterday / today / tomorrow)
- [x] Multiple servings per item
- [x] Demo org with auto-refreshing weekly menu
- [ ] Payment integration (Razorpay)
- [ ] AI Nutrition Coach (Anthropic API — schema reserved)
- [ ] Affiliate product recommendations (schema reserved)
- [ ] Mobile app (React Native)
- [ ] Weekly automated report emails to admins

---

## Demo

**Join code: `DEMO2025`**

The demo org is a fully configured hostel mess with a real weekly menu, global food database, and live analytics. The menu auto-clones every Monday via a pg_cron job — zero maintenance.

---

<div align="center">

Built for students who deserve to know what they're eating.

</div>
