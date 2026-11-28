import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

export function BentoGrid({
  children,
  className,
}: {
  children: ReactNode
  className?: string
}) {
  return (
    <div className={cn('grid grid-cols-1 gap-4 md:grid-cols-6 xl:grid-cols-12', className)}>
      {children}
    </div>
  )
}

export function BentoItem({
  children,
  colSpan = 6,
  className,
}: {
  children: ReactNode
  colSpan?: 3 | 4 | 5 | 6 | 7 | 8 | 12
  className?: string
}) {
  const spanMap: Record<number, string> = {
    3: 'md:col-span-3 xl:col-span-3',
    4: 'md:col-span-3 xl:col-span-4',
    5: 'md:col-span-6 xl:col-span-5',
    6: 'md:col-span-6 xl:col-span-6',
    7: 'md:col-span-6 xl:col-span-7',
    8: 'md:col-span-6 xl:col-span-8',
    12: 'md:col-span-6 xl:col-span-12',
  }
  return <div className={cn(spanMap[colSpan], className)}>{children}</div>
}
