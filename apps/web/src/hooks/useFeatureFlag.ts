import { resolveFeature, useFeatureFlagStore } from '@/stores/featureFlagStore';

export function useFeatureFlag(featureKey: string): { enabled: boolean; isLoading: boolean } {
  const isLoaded = useFeatureFlagStore((state) => state.isLoaded);
  const isLoading = useFeatureFlagStore((state) => state.isLoading);
  const enabled = useFeatureFlagStore((state) => resolveFeature(featureKey, state));

  return { enabled: isLoaded ? enabled : false, isLoading: isLoading || !isLoaded };
}
