import * as React from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'

const buttonVariants = cva(
    'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-semibold transition-colors disabled:pointer-events-none disabled:opacity-50 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600',
    {
        variants: {
            variant: {
                primary: 'bg-brand-700 text-paper shadow-sm hover:bg-brand-800',
                accent: 'bg-brand-600 text-paper shadow-sm hover:bg-brand-700',
                dark: 'bg-ink-900 text-paper hover:bg-ink-800',
                danger: 'bg-rust-600 text-paper shadow-sm hover:bg-rust-700',
                success: 'bg-signal-700 text-paper shadow-sm hover:bg-signal-800',
                outline: 'border border-ink-300 bg-paper text-ink-900 hover:bg-ink-50',
                ghost: 'text-ink-900 hover:bg-ink-50',
                subtle: 'bg-ink-50 text-ink-900 hover:bg-ink-100',
            },
            size: {
                sm: 'h-8 px-3 text-[13px]',
                md: 'h-10 px-4',
                lg: 'h-12 px-6 text-base',
                icon: 'h-10 w-10',
            },
        },
        defaultVariants: {
            variant: 'primary',
            size: 'md',
        },
    },
)

export interface ButtonProps
    extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> { }

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
    ({ className, variant, size, ...props }, ref) => {
        return <button ref={ref} className={cn(buttonVariants({ variant, size }), className)} {...props} />
    },
)
Button.displayName = 'Button'