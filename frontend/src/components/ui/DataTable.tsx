import { useMemo, useState, type ReactNode } from 'react'
import { Columns3, Rows3 } from 'lucide-react'
import { useTheme } from '@/contexts/ThemeContext'
import { SkeletonTable } from '@/components/ui/Skeleton'
import { cn } from '@/lib/utils'

export interface DataTableColumn<T> {
  id: string
  header: string
  align?: 'left' | 'right' | 'center'
  defaultHidden?: boolean
  cell: (row: T) => ReactNode
  headerClassName?: string
  cellClassName?: string
}

interface DataTableProps<T> {
  data: T[]
  columns: DataTableColumn<T>[]
  getRowId: (row: T) => string
  loading?: boolean
  emptyState?: ReactNode
  selectable?: boolean
  selectedIds?: string[]
  onSelectionChange?: (ids: string[]) => void
  bulkActions?: ReactNode
  toolbarLeft?: ReactNode
  stickyHeader?: boolean
  className?: string
}

export function DataTable<T>({
  data,
  columns,
  getRowId,
  loading = false,
  emptyState,
  selectable = false,
  selectedIds = [],
  onSelectionChange,
  bulkActions,
  toolbarLeft,
  stickyHeader = true,
  className,
}: DataTableProps<T>) {
  const { density, toggleDensity } = useTheme()
  const [hiddenCols, setHiddenCols] = useState<Set<string>>(
    () => new Set(columns.filter((c) => c.defaultHidden).map((c) => c.id)),
  )
  const [colMenuOpen, setColMenuOpen] = useState(false)

  const visibleCols = useMemo(
    () => columns.filter((c) => !hiddenCols.has(c.id)),
    [columns, hiddenCols],
  )

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds])
  const allVisibleSelected = data.length > 0 && data.every((row) => selectedSet.has(getRowId(row)))

  const toggleAll = () => {
    if (!onSelectionChange) return
    if (allVisibleSelected) {
      onSelectionChange([])
    } else {
      onSelectionChange(data.map(getRowId))
    }
  }

  const toggleOne = (id: string) => {
    if (!onSelectionChange) return
    if (selectedSet.has(id)) {
      onSelectionChange(selectedIds.filter((item) => item !== id))
    } else {
      onSelectionChange([...selectedIds, id])
    }
  }

  const toggleColumn = (colId: string) => {
    setHiddenCols((prev) => {
      const next = new Set(prev)
      if (next.has(colId)) {
        next.delete(colId)
      } else if (columns.length - next.size > 1) {
        next.add(colId)
      }
      return next
    })
  }

  if (loading) {
    return <SkeletonTable rows={6} />
  }

  if (data.length === 0 && emptyState) {
    return <>{emptyState}</>
  }

  return (
    <div className={cn('overflow-hidden rounded-2xl border border-border bg-surface shadow-card', className)}>
      {/* Bulk selection bar or toolbar */}
      {(toolbarLeft || selectable || columns.length > 3) && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-surface-raised/70 px-4 py-2.5">
          <div className="flex flex-wrap items-center gap-2">
            {selectable && selectedIds.length > 0 ? (
              <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-brand-700 dark:text-brand-300">
                <span>{selectedIds.length} selected</span>
                {bulkActions}
              </div>
            ) : (
              toolbarLeft
            )}
          </div>

          <div className="relative flex items-center gap-1.5">
            <button
              type="button"
              onClick={toggleDensity}
              className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface px-2 py-1 text-[11px] font-semibold text-muted-foreground hover:text-foreground"
              title="Toggle row density"
            >
              <Rows3 size={12} />
              <span className="capitalize">{density}</span>
            </button>
            <button
              type="button"
              onClick={() => setColMenuOpen((v) => !v)}
              aria-expanded={colMenuOpen}
              className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface px-2 py-1 text-[11px] font-semibold text-muted-foreground hover:text-foreground"
            >
              <Columns3 size={12} />
              Columns
            </button>
            {colMenuOpen && (
              <div className="absolute right-0 top-full z-30 mt-1.5 w-48 rounded-xl border border-border bg-surface p-2 shadow-lg">
                <p className="px-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  Visible Columns
                </p>
                {columns.map((col) => (
                  <label
                    key={col.id}
                    className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-xs text-foreground hover:bg-surface-raised"
                  >
                    <input
                      type="checkbox"
                      checked={!hiddenCols.has(col.id)}
                      onChange={() => toggleColumn(col.id)}
                      className="rounded border-input accent-brand-600"
                    />
                    <span className="truncate">{col.header}</span>
                  </label>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      <div className="max-h-[70vh] overflow-auto">
        <table className="min-w-full divide-y divide-border text-sm">
          <thead
            className={cn(
              'bg-surface-raised text-[11px] font-bold uppercase tracking-wider text-muted-foreground',
              stickyHeader && 'sticky top-0 z-10',
            )}
          >
            <tr>
              {selectable && (
                <th className="w-10 px-4 py-3 text-left">
                  <input
                    type="checkbox"
                    aria-label="Select all rows"
                    checked={allVisibleSelected}
                    onChange={toggleAll}
                    className="rounded border-input accent-brand-600"
                  />
                </th>
              )}
              {visibleCols.map((col) => (
                <th
                  key={col.id}
                  className={cn(
                    'px-4 py-3',
                    col.align === 'right'
                      ? 'text-right'
                      : col.align === 'center'
                        ? 'text-center'
                        : 'text-left',
                    col.headerClassName,
                  )}
                >
                  {col.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border bg-surface">
            {data.map((row) => {
              const id = getRowId(row)
              const checked = selectedSet.has(id)
              return (
                <tr
                  key={id}
                  className={cn(
                    'transition hover:bg-surface-raised/80',
                    checked && 'bg-brand-50/40 dark:bg-brand-500/10',
                  )}
                >
                  {selectable && (
                    <td className="px-4" style={{ paddingTop: 'var(--cell-py)', paddingBottom: 'var(--cell-py)' }}>
                      <input
                        type="checkbox"
                        aria-label={`Select row ${id}`}
                        checked={checked}
                        onChange={() => toggleOne(id)}
                        className="rounded border-input accent-brand-600"
                      />
                    </td>
                  )}
                  {visibleCols.map((col) => (
                    <td
                      key={col.id}
                      style={{ paddingTop: 'var(--cell-py)', paddingBottom: 'var(--cell-py)' }}
                      className={cn(
                        'px-4',
                        col.align === 'right'
                          ? 'text-right'
                          : col.align === 'center'
                            ? 'text-center'
                            : 'text-left',
                        col.cellClassName,
                      )}
                    >
                      {col.cell(row)}
                    </td>
                  ))}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
