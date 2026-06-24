interface SkeletonProps {
  /** Size/shape via Tailwind classes, e.g. "h-4 w-32" or "h-10 w-10 rounded-full". */
  className?: string;
}

export default function Skeleton({ className = '' }: SkeletonProps) {
  return <div aria-hidden="true" className={`animate-pulse rounded bg-[#EAF4EC] ${className}`} />;
}
