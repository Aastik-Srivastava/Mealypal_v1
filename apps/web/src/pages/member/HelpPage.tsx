const sections = [
  {
    title: 'Getting Started',
    items: [
      'Join an organization by entering the join code shared by your hostel or university admin.',
      "Today's Menu shows the mess menu published for your organization for the selected day.",
    ],
  },
  {
    title: 'Logging Meals',
    items: [
      'Tap a food item once to log it. It turns green after it is recorded.',
      'Use Add My Own Item when you ate something that is not on the menu.',
      'Tap an already logged food to add another serving or remove one serving.',
      'Remove one deletes the most recent serving for that food item.',
    ],
  },
  {
    title: 'Understanding Your Nutrition',
    items: [
      'The four rings track calories, protein, carbs, and fat for the day.',
      'Daily targets use BMR times a 1.45 activity multiplier, then adjust for your goal.',
      'Bulk adds calories, Maintain keeps calories steady, and Cut reduces calories.',
    ],
  },
  {
    title: 'Viewing Other Days',
    items: [
      "Use Yesterday, Today, and Tomorrow above the menu to browse another day's menu.",
      'Logging is only available for today so your daily totals stay tied to the correct date.',
    ],
  },
];

export default function MemberHelpPage() {
  return (
    <main className="min-h-screen bg-[#0F172A] px-4 py-8 text-white">
      <section className="mx-auto w-full max-w-4xl">
        <div className="mb-8">
          <p className="text-sm font-medium text-[#86EFAC]">Member Guide</p>
          <h1 className="mt-2 text-3xl font-semibold">Help</h1>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          {sections.map((section) => (
            <section key={section.title} className="rounded-lg border border-white/10 bg-white/5 p-5">
              <h2 className="text-lg font-semibold">{section.title}</h2>
              <div className="mt-4 space-y-3">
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
