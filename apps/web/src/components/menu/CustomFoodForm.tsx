import { useEffect, useState } from 'react';

interface CustomFoodFormProps {
  slotName: string;
  onSave: (data: { foodName: string; calories: number; proteinG: number }) => void;
  onClose: () => void;
}

export default function CustomFoodForm({ slotName, onSave, onClose }: CustomFoodFormProps) {
  const [foodName, setFoodName] = useState('');
  const [calories, setCalories] = useState('');
  const [protein, setProtein] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});

  // Dismiss on Escape.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  function handleSubmit() {
    const next: Record<string, string> = {};
    if (!foodName.trim()) next.foodName = 'Required';

    const cal = Number(calories);
    const pro = Number(protein);
    if (calories.trim() === '' || Number.isNaN(cal) || cal < 0) next.calories = 'Enter a number ≥ 0';
    if (protein.trim() === '' || Number.isNaN(pro) || pro < 0) next.protein = 'Enter a number ≥ 0';

    setErrors(next);
    if (Object.keys(next).length > 0) return;

    onSave({ foodName: foodName.trim(), calories: cal, proteinG: pro });
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 sm:items-center"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-t-2xl border border-[#E8EDE8] bg-white p-5 text-[#1A1A1A] shadow-xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        <div className="mb-4 flex items-start justify-between">
          <div>
            <h3 className="text-lg font-semibold">Add custom item</h3>
            <p className="text-sm text-[#555555]">for {slotName}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-md p-1 text-[#555555] hover:bg-white hover:text-[#1A1A1A]"
          >
            <CloseIcon />
          </button>
        </div>

        <div className="space-y-3">
          <Field label="Food Name" error={errors.foodName} required>
            <input
              autoFocus
              value={foodName}
              onChange={(e) => setFoodName(e.target.value)}
              placeholder="e.g. Homemade dal"
              className={inputClass(!!errors.foodName)}
            />
          </Field>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Calories (kcal)" error={errors.calories} required>
              <input
                type="number"
                inputMode="decimal"
                min="0"
                value={calories}
                onChange={(e) => setCalories(e.target.value)}
                className={inputClass(!!errors.calories)}
              />
            </Field>
            <Field label="Protein (g)" error={errors.protein} required>
              <input
                type="number"
                inputMode="decimal"
                min="0"
                value={protein}
                onChange={(e) => setProtein(e.target.value)}
                className={inputClass(!!errors.protein)}
              />
            </Field>
          </div>
        </div>

        <p className="mt-3 text-xs text-[#7A857A]">
          Only name, calories, and protein are tracked for custom items.
        </p>

        <div className="mt-4 flex gap-2">
          <button
            type="button"
            onClick={handleSubmit}
            className="flex-1 rounded-lg bg-[#4CAF6A] px-3 py-2.5 font-semibold text-[#1A1A1A] transition hover:bg-[#5BBF6E]"
          >
            Add Item
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[#E8EDE8] px-3 py-2.5 font-medium text-[#555555] transition hover:bg-white"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}

function Field({
  label,
  error,
  required,
  children,
}: {
  label: string;
  error?: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1 flex items-center gap-1 text-xs font-medium text-[#555555]">
        {label}
        {required && <span className="text-red-400">*</span>}
      </span>
      {children}
      {error && <span className="mt-1 block text-xs text-red-400">{error}</span>}
    </label>
  );
}

function inputClass(hasError: boolean): string {
  return [
    'w-full rounded-md border bg-[#F7F9F6] px-3 py-2.5 text-[#1A1A1A] placeholder:text-[#8A948A] outline-none transition',
    hasError
      ? 'border-red-500 focus:border-red-500 focus:ring-2 focus:ring-red-500/20'
      : 'border-[#E8EDE8] focus:border-[#4CAF6A] focus:ring-2 focus:ring-[#4CAF6A]/25',
  ].join(' ');
}

function CloseIcon() {
  return (
    <svg
      className="h-5 w-5"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M18 6 6 18M6 6l12 12" />
    </svg>
  );
}