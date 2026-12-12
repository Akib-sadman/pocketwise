import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Button } from './button'
import { PerformanceProvider } from '@/contexts/performance-context'

function renderButton(props: React.ComponentProps<typeof Button> = {}) {
  return render(
    <PerformanceProvider>
      <Button {...props}>Click me</Button>
    </PerformanceProvider>
  )
}

describe('Button', () => {
  it('renders as a native button by default', () => {
    renderButton()
    const button = screen.getByRole('button', { name: 'Click me' })
    expect(button.tagName).toBe('BUTTON')
  })

  it('applies destructive variant classes', () => {
    renderButton({ variant: 'destructive' })
    expect(screen.getByRole('button')).toHaveClass('bg-destructive')
  })

  it('applies the requested size classes', () => {
    renderButton({ size: 'lg' })
    expect(screen.getByRole('button')).toHaveClass('h-11')
  })

  it('is disabled and unclickable when the disabled prop is set', async () => {
    const onClick = vi.fn()
    render(
      <PerformanceProvider>
        <Button disabled onClick={onClick}>
          Disabled
        </Button>
      </PerformanceProvider>
    )
    const button = screen.getByRole('button', { name: 'Disabled' })
    expect(button).toBeDisabled()
    await userEvent.click(button)
    expect(onClick).not.toHaveBeenCalled()
  })

  it('fires onClick when a real user click happens', async () => {
    const onClick = vi.fn()
    render(
      <PerformanceProvider>
        <Button onClick={onClick}>Go</Button>
      </PerformanceProvider>
    )
    await userEvent.click(screen.getByRole('button', { name: 'Go' }))
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('renders as the child element when asChild is set, not a nested button', () => {
    render(
      <PerformanceProvider>
        <Button asChild>
          <a href="/somewhere">Link button</a>
        </Button>
      </PerformanceProvider>
    )
    const link = screen.getByRole('link', { name: 'Link button' })
    expect(link.tagName).toBe('A')
    expect(link).toHaveAttribute('href', '/somewhere')
  })
})
