import * as React from 'react'
import { Link } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'
import { cn } from '@/lib/utils'

export interface Crumb {
    label: string
    to?: string
}

interface PageHeaderProps {
    title: string
    description?: React.ReactNode
    breadcrumbs?: Crumb[]
    actions?: React.ReactNode
    eyebrow?: React.ReactNode
    className?: string
}

/** One consistent page title block: breadcrumbs, title, description, actions. */
export function PageHeader({ title, description, breadcrumbs, actions, eyebrow, className }: PageHeaderProps) {
    return (
        <header className={cn('flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between', className)}>
            <div className="min-w-0 space-y-1">
                {breadcrumbs && breadcrumbs.length > 0 && (
                    <nav aria-label="Breadcrumb">
                        <ol className="flex flex-wrap items-center gap-1 text-[11px] font-medium text-ink-500">
                            {breadcrumbs.map((c, i) => (
                                <li key={`${c.label}-${i}`} className="flex items-center gap-1">
                                    {i > 0 && <ChevronRight className="h-3 w-3 text-ink-300" aria-hidden />}
                                    {c.to && i < breadcrumbs.length - 1 ? (
                                        <Link to={c.to} className="hover:text-brand-700 hover:underline">
                                            {c.label}
                                        </Link>
                                    ) : (
                                        <span aria-current={i === breadcrumbs.length - 1 ? 'page' : undefined} className="text-ink-700">
                                            {c.label}
                                        </span>
                                    )}
                                </li>
                            ))}
                        </ol>
                    </nav>
                )}
                {eyebrow}
                <h1 className="text-xl font-bold tracking-tight text-ink-900 sm:text-2xl">{title}</h1>
                {description && <p className="max-w-3xl text-sm text-ink-600">{description}</p>}
            </div>
            {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </header>
    )
}
