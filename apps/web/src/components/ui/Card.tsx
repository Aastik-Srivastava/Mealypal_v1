import type { ReactNode } from 'react';

type Padding = 'sm' | 'md' | 'lg';

interface CardProps {
  children: ReactNode;
  className?: string;
  padding?: Padding;
}

const PADDING: Record<Padding, string> = {
  sm: 'p-4',
  md: 'p-5',
  lg: 'p-6',
};

export default function Card({ children, className = '', padding = 'md' }: CardProps) {
  return (
    <div className={`rounded-2xl border border-[#E8EDE8] bg-white shadow-[0_2px_12px_rgba(0,0,0,0.05)] ${PADDING[padding]} ${className}`}>
      {children}
    </div>
  );
}
