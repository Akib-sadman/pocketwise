import { describe, it, expect } from 'vitest'
import { reducer } from './use-toast'

const makeToast = (id: string, overrides: Record<string, unknown> = {}) => ({
  id,
  title: `Toast ${id}`,
  open: true,
  ...overrides,
})

describe('toast reducer', () => {
  it('adds a toast to an empty state', () => {
    const state = reducer({ toasts: [] }, { type: 'ADD_TOAST', toast: makeToast('1') })
    expect(state.toasts).toHaveLength(1)
    expect(state.toasts[0].id).toBe('1')
  })

  it('enforces the single-toast limit by dropping the oldest', () => {
    const withFirst = reducer({ toasts: [] }, { type: 'ADD_TOAST', toast: makeToast('1') })
    const withSecond = reducer(withFirst, { type: 'ADD_TOAST', toast: makeToast('2') })
    expect(withSecond.toasts).toHaveLength(1)
    expect(withSecond.toasts[0].id).toBe('2')
  })

  it('updates only the matching toast by id', () => {
    const state = { toasts: [makeToast('1'), makeToast('2')] }
    const updated = reducer(state, { type: 'UPDATE_TOAST', toast: { id: '1', title: 'Updated' } })
    expect(updated.toasts.find((t) => t.id === '1')?.title).toBe('Updated')
    expect(updated.toasts.find((t) => t.id === '2')?.title).toBe('Toast 2')
  })

  it('dismissing a specific id sets only that toast to closed', () => {
    const state = { toasts: [makeToast('1'), makeToast('2')] }
    const dismissed = reducer(state, { type: 'DISMISS_TOAST', toastId: '1' })
    expect(dismissed.toasts.find((t) => t.id === '1')?.open).toBe(false)
    expect(dismissed.toasts.find((t) => t.id === '2')?.open).toBe(true)
  })

  it('dismissing with no id closes every toast', () => {
    const state = { toasts: [makeToast('1'), makeToast('2')] }
    const dismissed = reducer(state, { type: 'DISMISS_TOAST' })
    expect(dismissed.toasts.every((t) => t.open === false)).toBe(true)
  })

  it('removing a specific id filters only that toast out', () => {
    const state = { toasts: [makeToast('1'), makeToast('2')] }
    const removed = reducer(state, { type: 'REMOVE_TOAST', toastId: '1' })
    expect(removed.toasts.map((t) => t.id)).toEqual(['2'])
  })

  it('removing with no id clears every toast', () => {
    const state = { toasts: [makeToast('1'), makeToast('2')] }
    const removed = reducer(state, { type: 'REMOVE_TOAST', toastId: undefined })
    expect(removed.toasts).toHaveLength(0)
  })
})
