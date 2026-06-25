import { useEffect, useMemo, useState } from 'react';

interface UseCountUpOptions {
  duration?: number;
  decimals?: number;
}

function easeOutQuart(t: number): number {
  return 1 - Math.pow(1 - t, 4);
}

export default function useCountUp(
  value: number | null | undefined,
  { duration = 800, decimals = 0 }: UseCountUpOptions = {},
): number {
  const target = typeof value === 'number' && Number.isFinite(value) ? value : 0;
  const [displayValue, setDisplayValue] = useState(0);

  const prefersReducedMotion = useMemo(() => {
    if (typeof window === 'undefined') return true;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }, []);

  useEffect(() => {
    if (prefersReducedMotion || duration <= 0) {
      setDisplayValue(target);
      return;
    }

    let frame = 0;
    let start: number | null = null;
    const from = 0;
    const delta = target - from;

    function tick(timestamp: number) {
      if (start === null) start = timestamp;
      const elapsed = timestamp - start;
      const progress = Math.min(elapsed / duration, 1);
      const next = from + delta * easeOutQuart(progress);
      setDisplayValue(Number(next.toFixed(decimals)));

      if (progress < 1) {
        frame = requestAnimationFrame(tick);
      }
    }

    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [decimals, duration, prefersReducedMotion, target]);

  return displayValue;
}
