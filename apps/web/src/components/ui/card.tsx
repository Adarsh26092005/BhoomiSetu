import * as React from 'react'
import { cn } from '@/lib/utils'

export function Card({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
    return <div className={cn('rounded-lg border border-ink-200 bg-paper shadow-card', className)} {...props} />
}

interface CardHeaderProps {
    title: React.ReactNode
    description?: React.ReactNode
    icon?: React.ReactNode
    actions?: React.ReactNode
    className?: string
}

export function CardHeader({ title, description, icon, actions, className }: CardHeaderProps) {
    return (
        <div className={cn('flex items-start justify-between gap-3 border-b border-ink-100 px-4 py-3 sm:px-5', className)}>
            <div className="flex min-w-0 items-start gap-2.5">
                {icon && <span className="mt-0.5 text-brand-700" aria-hidden>{icon}</span>}
                <div className="min-w-0">
                    <h2 className="text-sm font-semibold text-ink-900">{title}</h2>
                    {description && <p className="mt-0.5 text-xs text-ink-500">{description}</p>}
                </div>
            </div>
            {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
        </div>
    )
}

export function CardBody({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
    return <div className={cn('px-4 py-4 sm:px-5', className)} {...props} />
}
