import { HeartPulse } from 'lucide-react';
import { cn } from '@/lib/utils';

interface BrandLogoProps {
  size?: 'sm' | 'md' | 'lg';
  className?: string;
  subtitle?: string;
}

export function BrandLogo({ size = 'md', className, subtitle }: BrandLogoProps) {
  const iconSizes = {
    sm: 'h-9 w-9 rounded-xl',
    md: 'h-12 w-12 rounded-2xl',
    lg: 'h-14 w-14 rounded-2xl',
  };

  const heartSizes = {
    sm: 'h-5 w-5',
    md: 'h-7 w-7',
    lg: 'h-8 w-8',
  };

  const textSizes = {
    sm: 'text-xl',
    md: 'text-2xl',
    lg: 'text-3xl',
  };

  return (
    <div className={cn('inline-flex items-center gap-3', className)}>
      <div
        className={cn(
          'flex shrink-0 items-center justify-center bg-[#0F766E] text-white shadow-md shadow-teal-900/15',
          iconSizes[size]
        )}
        aria-hidden="true"
      >
        <HeartPulse className={heartSizes[size]} strokeWidth={2.4} />
      </div>
      <div className="flex flex-col text-left">
        <span
          className={cn(
            'font-extrabold tracking-tight text-slate-900 leading-none',
            textSizes[size]
          )}
        >
          Saúde <span className="text-[#0F766E]">Diária</span>
        </span>
        {subtitle && (
          <span className="mt-1 text-sm font-medium text-slate-600">
            {subtitle}
          </span>
        )}
      </div>
    </div>
  );
}
