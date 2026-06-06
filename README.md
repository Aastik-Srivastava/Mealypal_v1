# MealyPAL

MealyPAL is a React and Supabase meal planning app for managing menus, members, and food workflows.

## Tech Stack

- React
- Vite
- TypeScript
- Tailwind CSS
- Supabase
- Zustand

## Local Setup

```bash
git clone <repository-url>
cd mealypal
pnpm install
cd apps/web
cp .env.example .env.local
```

Fill in your Supabase values in `apps/web/.env.local`:

```bash
VITE_SUPABASE_URL=your_supabase_url_here
VITE_SUPABASE_ANON_KEY=your_supabase_anon_key_here
```

Start the development server:

```bash
pnpm dev
```

## Folder Structure

```text
mealypal/
├── apps/
│   └── web/
│       ├── public/
│       ├── src/
│       │   ├── components/
│       │   │   ├── charts/
│       │   │   ├── food/
│       │   │   ├── layout/
│       │   │   ├── menu/
│       │   │   └── ui/
│       │   ├── hooks/
│       │   ├── pages/
│       │   │   ├── admin/
│       │   │   ├── auth/
│       │   │   ├── member/
│       │   │   └── superadmin/
│       │   ├── services/
│       │   ├── stores/
│       │   ├── types/
│       │   └── utils/
│       └── supabase/
│           └── migrations/
└── README.md
```
