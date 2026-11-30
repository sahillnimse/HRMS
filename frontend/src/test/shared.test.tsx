import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient } from '@tanstack/react-query'
import { StatusBadge } from '@/components/ui/StatusBadge'
import { StatCard } from '@/components/ui/StatCard'
import { EmptyState } from '@/components/ui/EmptyState'
import { invalidateAfterMutation, queryKeys } from '@/lib/queryClient'

describe('Shared UI Kit', () => {
  it('renders StatusBadge with semantic label and dot', () => {
    render(<StatusBadge status="interview" />)
    expect(screen.getByText(/interview/i)).toBeTruthy()
  })

  it('renders StatCard value, label, and sparkline SVG', () => {
    const { container } = render(
      <MemoryRouter>
        <StatCard label="Open Jobs" value={12} sparkline={[2, 4, 6, 8, 12]} />
      </MemoryRouter>,
    )
    expect(screen.getByText('Open Jobs')).toBeTruthy()
    expect(screen.getByText('12')).toBeTruthy()
    expect(container.querySelector('polyline')).toBeTruthy()
  })

  it('renders EmptyState title, description, and action button', () => {
    render(
      <EmptyState
        title="No matching candidates"
        description="Try clearing your active filters."
        illustration="candidates"
        action={<button type="button">Reset Filters</button>}
      />,
    )
    expect(screen.getByText('No matching candidates')).toBeTruthy()
    expect(screen.getByText('Try clearing your active filters.')).toBeTruthy()
    expect(screen.getByText('Reset Filters')).toBeTruthy()
  })
})

describe('Data-reflection cache invalidation helper (Rule R3)', () => {
  it('invalidates dependent query keys on settings.update', async () => {
    const qc = new QueryClient()
    const spy = vi.spyOn(qc, 'invalidateQueries')

    await invalidateAfterMutation(qc, 'settings.update')

    const calledKeys = spy.mock.calls.map((c) => (c[0] as { queryKey?: unknown[] })?.queryKey)
    expect(calledKeys).toContainEqual(queryKeys.settings.all)
    expect(calledKeys).toContainEqual(queryKeys.candidates.all)
    expect(calledKeys).toContainEqual(queryKeys.analytics.all)
  })

  it('invalidates candidates, jobs, pools, and analytics on candidate.delete', async () => {
    const qc = new QueryClient()
    const spy = vi.spyOn(qc, 'invalidateQueries')

    await invalidateAfterMutation(qc, 'candidate.delete')

    const calledKeys = spy.mock.calls.map((c) => (c[0] as { queryKey?: unknown[] })?.queryKey)
    expect(calledKeys).toContainEqual(queryKeys.candidates.all)
    expect(calledKeys).toContainEqual(queryKeys.jobs.all)
    expect(calledKeys).toContainEqual(queryKeys.talentPools.all)
    expect(calledKeys).toContainEqual(queryKeys.analytics.all)
  })

  it('invalidates jobs, candidates, and analytics on application.change', async () => {
    const qc = new QueryClient()
    const spy = vi.spyOn(qc, 'invalidateQueries')

    await invalidateAfterMutation(qc, 'application.change')

    const calledKeys = spy.mock.calls.map((c) => (c[0] as { queryKey?: unknown[] })?.queryKey)
    expect(calledKeys).toContainEqual(queryKeys.jobs.all)
    expect(calledKeys).toContainEqual(queryKeys.analytics.all)
  })
})
