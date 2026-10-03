export interface Toast {
  id: number
  tone: 'success' | 'danger' | 'info'
  message: string
}

let nextId = 1

export function useToast() {
  const toasts = useState<Toast[]>('toasts', () => [])

  function dismiss(id: number) {
    toasts.value = toasts.value.filter(t => t.id !== id)
  }

  function show(message: string, tone: Toast['tone'] = 'info', durationMs = 4000) {
    const id = nextId++
    toasts.value = [...toasts.value, { id, tone, message }]
    if (import.meta.client) setTimeout(() => dismiss(id), durationMs)
  }

  return {
    toasts,
    dismiss,
    success: (message: string) => show(message, 'success'),
    error: (message: string) => show(message, 'danger'),
    info: (message: string) => show(message, 'info'),
  }
}
