import { cva, type VariantProps } from 'class-variance-authority';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import type {
  ButtonHTMLAttributes,
  HTMLAttributes,
  InputHTMLAttributes,
  LabelHTMLAttributes,
  TextareaHTMLAttributes,
} from 'react';

/** shadcn/ui-style primitives on the Holiday Tribe tokens (globals.css @theme). */
export const cn = (...v: ClassValue[]) => twMerge(clsx(v));

const button = cva(
  'inline-flex items-center justify-center gap-2 rounded-md text-sm font-medium transition-colors disabled:pointer-events-none disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary min-h-9',
  {
    variants: {
      variant: {
        primary: 'bg-primary text-primary-text hover:bg-primary/90',
        secondary: 'border border-border bg-surface text-ink hover:bg-bg',
        danger: 'bg-danger text-white hover:bg-danger/90',
        ghost: 'text-ink hover:bg-bg',
        avni: 'bg-avni text-ink hover:bg-avni/90',
      },
      size: { sm: 'h-8 px-3', md: 'h-10 px-4', lg: 'h-12 px-6 text-base' },
    },
    defaultVariants: { variant: 'primary', size: 'md' },
  },
);

export function Button({
  className,
  variant,
  size,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & VariantProps<typeof button>) {
  return <button className={cn(button({ variant, size }), className)} {...props} />;
}

export function Card({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('rounded-lg border border-border bg-surface p-4', className)} {...props} />;
}

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn(
        'h-10 w-full rounded-md border border-border bg-surface px-3 text-sm outline-none focus:border-primary',
        className,
      )}
      {...props}
    />
  );
}

export function Textarea({ className, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      className={cn(
        'w-full rounded-md border border-border bg-surface px-3 py-2 text-sm outline-none focus:border-primary',
        className,
      )}
      {...props}
    />
  );
}

const badge = cva(
  'inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold whitespace-nowrap',
  {
    variants: {
      tone: {
        danger: 'bg-danger text-white',
        dangerSoft: 'bg-danger-soft text-danger',
        warning: 'bg-warning-soft text-warning-ink',
        success: 'bg-success-soft text-success-ink',
        neutral: 'bg-bg text-ink-muted border border-border',
        primary: 'bg-primary text-primary-text',
        avni: 'bg-avni-soft text-avni-ink',
      },
    },
    defaultVariants: { tone: 'neutral' },
  },
);

export function Badge({
  className,
  tone,
  ...props
}: HTMLAttributes<HTMLSpanElement> & VariantProps<typeof badge>) {
  return <span className={cn(badge({ tone }), className)} {...props} />;
}

const SEV_TONE = { SEV1: 'danger', SEV2: 'warning', SEV3: 'primary', SEV4: 'neutral' } as const;
export function SevChip({ severity }: { severity: string }) {
  return <Badge tone={SEV_TONE[severity as keyof typeof SEV_TONE] ?? 'neutral'}>{severity}</Badge>;
}

const STATUS_TONE: Record<string, VariantProps<typeof badge>['tone']> = {
  open: 'neutral',
  ai_handling: 'avni',
  waiting_human: 'dangerSoft',
  human_active: 'success',
  resolved: 'neutral',
};
export function StatusChip({ status }: { status: string }) {
  return <Badge tone={STATUS_TONE[status] ?? 'neutral'}>{status.replace(/_/g, ' ')}</Badge>;
}

export function Label({ className, ...props }: LabelHTMLAttributes<HTMLLabelElement>) {
  return <label className={cn('mb-1 block text-xs font-medium text-ink-muted', className)} {...props} />;
}
