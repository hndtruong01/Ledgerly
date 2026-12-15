// lib/tasks/task-visibility.ts — Document visibility listener for background tasks
export const bindDocumentVisibilityListener = (
  onVisibilityChange: (isHidden: boolean) => void,
): (() => void) => {
  if (typeof document === 'undefined') return () => {}
  const sync = (): void => {
    onVisibilityChange(document.visibilityState === 'hidden')
  }
  document.addEventListener('visibilitychange', sync)
  sync()
  return () => document.removeEventListener('visibilitychange', sync)
}
