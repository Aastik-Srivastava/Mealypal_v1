import { useCallback, useEffect, useState } from 'react';

import { getMealTypes } from '@/services/mealTypeService';
import type { MealType } from '@/services/mealTypeService';

export function useMealTypes(orgId: string | undefined) {
  const [mealTypes, setMealTypes] = useState<MealType[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refetch = useCallback(async () => {
    if (!orgId) {
      setMealTypes([]);
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    setError(null);
    try {
      setMealTypes(await getMealTypes(orgId));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load meal types.');
    } finally {
      setIsLoading(false);
    }
  }, [orgId]);

  useEffect(() => {
    refetch();
  }, [refetch]);

  return { mealTypes, setMealTypes, isLoading, error, refetch };
}