import type { ApiError, ApiErrorCode } from '#shared/types/api'

export interface ParsedApiError {
  code: ApiErrorCode | 'NETWORK_ERROR'
  message: string
  fields: Record<string, string>
}

/** Extracts the standard `{ error }` body from a failed $fetch call. */
export function parseApiError(error: unknown): ParsedApiError {
  const body = (error as { data?: Partial<ApiError> })?.data
  if (body?.error) {
    return { code: body.error.code, message: body.error.message, fields: body.error.fields ?? {} }
  }
  return { code: 'NETWORK_ERROR', message: 'ارتباط با سرور برقرار نشد. اتصال اینترنت خود را بررسی کنید.', fields: {} }
}

/** Only allow same-site relative redirects (prevents open redirects via ?redirect=). */
export function safeRedirect(value: unknown, fallback = '/account'): string {
  return typeof value === 'string' && value.startsWith('/') && !value.startsWith('//') ? value : fallback
}
