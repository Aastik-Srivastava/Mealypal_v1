import { Link } from 'react-router-dom';

const sections = [
  {
    title: 'Getting Started',
    items: [
      'MealyPAL helps organizations publish mess menus, let members log meals, and understand nutrition and participation trends.',
      'Share your join code from the Members page. Students use that code during onboarding to join your organization.',
      'Set up meal types before building menus so breakfast, lunch, snacks, and dinner appear in the right order.',
    ],
    action: { label: 'Meal Types', to: '/admin/meal-types' },
  },
  {
    title: 'Building Menus',
    items: [
      'Build a weekly menu by choosing the week, adding each day, then adding slots and foods under the correct meal type.',
      'CSV upload expects day, meal type, food name, and macro columns. Use the template download in Menu Builder for the exact format.',
      'Food matching checks the global database first, then organization foods, then leaves unmatched foods for manual macro entry.',
      'Organization-specific foods are useful for local recipes or portion sizes that differ from the global database.',
    ],
  },
  {
    title: 'Understanding Analytics',
    items: [
      'Active Members means members who logged at least one meal in the last 7 days.',
      'Nutrition Score weighs protein 35%, consistency 20%, diversity 20%, and participation 25%.',
      'Lower logging participation detected is a hypothesis about meals with fewer logs, not confirmed wastage.',
      'Served macros come from planned menus. Logged macros come from what members actually record.',
    ],
  },
  {
    title: 'Managing Members',
    items: [
      'Remove a member from the Members page using the action at the end of their row.',
      'Removed members are marked inactive with is_active = false. Their historical data is preserved.',
      'Members join by entering the organization join code shared by an admin.',
    ],
  },
];

export default function AdminHelpPage() {
  return (
    <main className="min-h-screen bg-[#0F172A] px-4 py-8 text-white">
      <section className="mx-auto w-full max-w-4xl">
        <div className="mb-8">
          <p className="text-sm font-medium text-[#86EFAC]">Admin Guide</p>
          <h1 className="mt-2 text-3xl font-semibold">Help</h1>
        </div>

        <div className="grid gap-4">
          {sections.map((section) => (
            <section key={section.title} className="rounded-lg border border-white/10 bg-white/5 p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-lg font-semibold">{section.title}</h2>
                {section.action ? (
                  <Link
                    to={section.action.to}
                    className="rounded-md border border-[#86EFAC]/40 px-3 py-1.5 text-sm font-semibold text-[#86EFAC] transition hover:bg-[#86EFAC]/10"
                  >
                    {section.action.label}
                  </Link>
                ) : null}
              </div>
              <div className="mt-4 grid gap-3 md:grid-cols-2">
                {section.items.map((item) => (
                  <p key={item} className="rounded-md bg-[#111827] p-3 text-sm leading-6 text-slate-200">
                    {item}
                  </p>
                ))}
              </div>
            </section>
          ))}
        </div>
      </section>
    </main>
  );
}
