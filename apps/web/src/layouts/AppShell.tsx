import * as React from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { Header } from '@/components/layout/Header'
import { Sidebar } from '@/components/layout/Sidebar'
import { TableSkeleton } from '@/components/ui/data-state'

export function AppShell() {
    const { pathname } = useLocation()
    const mainRef = React.useRef<HTMLElement>(null)

    // Each page change starts at the top, and focus moves to the content for screen readers.
    React.useEffect(() => {
        window.scrollTo({ top: 0 })
        mainRef.current?.focus({ preventScroll: true })
    }, [pathname])

    return (
        <div className="flex min-h-screen flex-col bg-paper-subtle text-ink-900">
            <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[80] focus:rounded-md focus:bg-paper focus:px-3 focus:py-2 focus:text-sm focus:shadow-raised">
                Skip to content
            </a>
            <Header />
            <div className="flex flex-1">
                <Sidebar />
                <main id="main-content" ref={mainRef} tabIndex={-1} className="min-w-0 flex-1 px-4 py-5 outline-none sm:px-6 lg:px-8 lg:py-7">
                    <div className="mx-auto w-full max-w-[1440px]">
                        <React.Suspense fallback={<div className="rounded-lg border border-ink-200 bg-paper"><TableSkeleton rows={8} /></div>}>
                            <Outlet />
                        </React.Suspense>
                    </div>
                </main>
            </div>
        </div>
    )
}
