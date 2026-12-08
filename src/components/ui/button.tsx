import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2.5 whitespace-normal text-center rounded-xl font-semibold transition-all duration-150 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-teal-500/40 disabled:pointer-events-none disabled:opacity-50 cursor-pointer active:scale-[0.99]',
  {
    variants: {
      variant: {
        default:
          'bg-[#0F766E] text-white shadow-sm hover:bg-[#115E59]',
        success:
          'bg-[#16A34A] text-white shadow-sm hover:bg-[#15803D]',
        warning:
          'bg-[#D97706] text-white shadow-sm hover:bg-[#B45309]',
        destructive:
          'bg-[#DC2626] text-white shadow-sm hover:bg-[#B91C1C]',
        outline:
          'border-2 border-slate-300 bg-white text-slate-900 hover:bg-slate-100 hover:border-slate-400',
        ghost:
          'text-slate-700 hover:bg-slate-100 hover:text-slate-900',
        link:
          'text-[#0F766E] underline-offset-4 hover:underline font-bold',
      },
      size: {
        default: 'min-h-[52px] px-5 py-3 text-base',
        sm: 'min-h-[44px] px-4 py-2 text-sm',
        lg: 'min-h-[60px] px-6 py-4 text-lg',
        icon: 'h-12 w-12',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, ...props }, ref) => {
    return (
      <button
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        {...props}
      />
    );
  }
);
Button.displayName = 'Button';

export { Button, buttonVariants };
