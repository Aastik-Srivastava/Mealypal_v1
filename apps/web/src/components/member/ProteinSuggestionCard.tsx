import Card from '@/components/ui/Card';
import { useFeatureFlag } from '@/hooks/useFeatureFlag';
import { getProteinSuggestions, type DietPreference } from '@/utils/proteinSuggestions';

interface ProteinSuggestionCardProps {
  proteinGapG: number;
  dietPreference: DietPreference | null;
}

export default function ProteinSuggestionCard({
  proteinGapG,
  dietPreference,
}: ProteinSuggestionCardProps) {
  const { enabled } = useFeatureFlag('student.smart_suggestions');
  const suggestions = getProteinSuggestions(proteinGapG, dietPreference);

  if (!enabled || proteinGapG <= 0) return null;

  const displayGap = Math.ceil(proteinGapG);

  return (
    <Card className="mb-8" padding="sm">
      <p className="text-sm font-medium text-[#1A1A1A]">
        You&rsquo;re {displayGap}g short of today&rsquo;s protein target
      </p>
      {suggestions.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {suggestions.map((suggestion) => (
            <span
              key={suggestion}
              className="rounded-full bg-[#EAF4EC] px-3 py-1 text-xs font-medium text-[#2F6845]"
            >
              {suggestion}
            </span>
          ))}
        </div>
      )}
    </Card>
  );
}
