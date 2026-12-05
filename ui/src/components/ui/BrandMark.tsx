import React from 'react';
import { cn } from './GlassPrimitives';

/**
 * Bespoke geometric Classpane brand emblem (rounded timepiece arc + schedule meridian),
 * inheriting theme accent tokens cleanly instead of reusing the AI Sparkles icon.
 */
export const BrandMark: React.FC<{
  size?: 'sm' | 'lg';
  className?: string;
}> = ({ size = 'sm', className }) => {
  const isLg = size === 'lg';
  return (
    <span
      aria-hidden
      className={cn(
        'relative inline-flex shrink-0 items-center justify-center overflow-hidden border border-white/20',
        isLg
          ? 'h-16 w-16 rounded-[20px] shadow-[0_12px_32px_-8px_var(--accent-glow)]'
          : 'h-5 w-5 rounded-[6px] shadow-[0_0_12px_var(--accent-glow)]',
        className
      )}
      style={{
        background: 'linear-gradient(135deg, var(--accent) 0%, var(--accent-strong) 100%)',
      }}
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        className={isLg ? 'h-8 w-8' : 'h-3.5 w-3.5'}
        style={{ color: 'var(--on-accent)' }}
      >
        {/* Outer open orbital ring representing daily cycle */}
        <path
          d="M12 4.25a7.75 7.75 0 1 0 7.12 4.68"
          stroke="currentColor"
          strokeWidth="2.1"
          strokeLinecap="round"
        />
        {/* Crisp clock hands forming a subtle 'U' / time progression */}
        <path
          d="M12 7.5V12.2L15.4 14.1"
          stroke="currentColor"
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* Meridian accent dot */}
        <circle cx="18.25" cy="5.75" r="1.75" fill="currentColor" />
      </svg>
    </span>
  );
};
