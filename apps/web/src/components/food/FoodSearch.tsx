import { useEffect, useRef, useState } from 'react';

import { searchFoods } from '@/services/foodService';
import type { Food, OrgFood } from '@/services/foodService';

type SearchResult = (Food | OrgFood) & { source: 'global' | 'local' };

type FoodSearchProps = {
  orgId: string;
  onSelect: (food: Food | OrgFood, source: 'global' | 'local') => void;
  placeholder?: string;
  autoFocus?: boolean;
};

const formatMacroSummary = (food: Food | OrgFood) =>
  `${food.calories} kcal | ${food.protein}g protein`;

function SearchIcon() {
  return (
    <svg
      className="h-4 w-4 text-slate-400"
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth={2}
      aria-hidden="true"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="m21 21-5.197-5.197m0 0A7.5 7.5 0 1 0 5.196 5.196a7.5 7.5 0 0 0 10.607 10.607Z"
      />
    </svg>
  );
}

function Spinner() {
  return (
    <svg
      className="h-4 w-4 animate-spin text-green-400"
      fill="none"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path
        className="opacity-75"
        fill="currentColor"
        d="M4 12a8 8 0 0 1 8-8V0C5.373 0 0 5.373 0 12h4z"
      />
    </svg>
  );
}

function SourceBadge({ source }: { source: 'global' | 'local' }) {
  if (source === 'global') {
    return (
      <span className="rounded-full border border-green-500/40 bg-green-500/10 px-2 py-0.5 text-xs font-medium text-green-300">
        Global
      </span>
    );
  }

  return (
    <span className="rounded-full border border-blue-500/40 bg-blue-500/10 px-2 py-0.5 text-xs font-medium text-blue-300">
      Local
    </span>
  );
}

function FoodSearch({
  orgId,
  onSelect,
  placeholder = 'Search foods...',
  autoFocus = false,
}: FoodSearchProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [term, setTerm] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!term.trim()) {
      setResults([]);
      setIsLoading(false);
      setHasSearched(false);
      setError(null);
      return;
    }

    setIsLoading(true);
    setError(null);

    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const data = await searchFoods(term, orgId);
          setResults(data);
          setHasSearched(true);
        } catch (searchError) {
          setResults([]);
          setHasSearched(true);
          setError(
            searchError instanceof Error
              ? searchError.message
              : 'Failed to search foods. Please try again.',
          );
        } finally {
          setIsLoading(false);
        }
      })();
    }, 300);

    return () => window.clearTimeout(timer);
  }, [term, orgId]);

  useEffect(() => {
    const handlePointerDown = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const handleSelect = (result: SearchResult) => {
    onSelect(result, result.source);
    setTerm('');
    setResults([]);
    setHasSearched(false);
    setIsOpen(false);
  };

  const showDropdown = isOpen && term.trim().length > 0;

  return (
    <div ref={containerRef} className="relative w-full">
      <div className="relative">
        <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center">
          <SearchIcon />
        </span>
        <input
          className="w-full rounded-md border border-slate-700 bg-slate-900 py-2.5 pl-10 pr-10 text-white outline-none transition placeholder:text-slate-500 focus:border-green-500 focus:ring-2 focus:ring-green-500/20"
          type="search"
          value={term}
          onChange={(event) => {
            setTerm(event.target.value);
            setIsOpen(true);
          }}
          onFocus={() => setIsOpen(true)}
          placeholder={placeholder}
          autoFocus={autoFocus}
        />
        {isLoading ? (
          <span className="absolute inset-y-0 right-3 flex items-center">
            <Spinner />
          </span>
        ) : null}
      </div>

      {showDropdown ? (
        <div className="absolute z-20 mt-2 w-full overflow-hidden rounded-lg border border-slate-700 bg-slate-800 shadow-xl">
          {isLoading ? (
            <div className="flex items-center gap-2 px-4 py-3 text-sm text-slate-400">
              <Spinner />
              Searching...
            </div>
          ) : error ? (
            <div className="px-4 py-3 text-sm text-red-200">{error}</div>
          ) : hasSearched && results.length === 0 ? (
            <div className="px-4 py-3 text-sm text-slate-400">No results found</div>
          ) : (
            <ul className="max-h-72 overflow-y-auto">
              {results.map((result) => (
                <li key={`${result.source}-${result.id}`}>
                  <button
                    type="button"
                    className="flex w-full items-start justify-between gap-3 border-b border-slate-700/70 px-4 py-3 text-left transition last:border-b-0 hover:bg-slate-900/80"
                    onClick={() => handleSelect(result)}
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium text-white">{result.name}</p>
                      <p className="mt-1 text-sm text-slate-400">{formatMacroSummary(result)}</p>
                    </div>
                    <SourceBadge source={result.source} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  );
}

export default FoodSearch;
