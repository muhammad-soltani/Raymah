import type { EventHandlerRequest, H3Event } from 'h3'
import { ZodError, type ZodType } from 'zod'
import type { ApiError, ApiErrorCode, ApiSuccess, PaginationMeta } from '#shared/types/api'

const STATUS_BY_CODE: Record<ApiErrorCode, number> = {
  VALIDATION_ERROR: 422,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  RATE_LIMITED: 429,
  OUT_OF_STOCK: 409,
  PAYMENT_FAILED: 402,
  UPLOAD_FAILED: 400,
  INTERNAL_ERROR: 500,
}

const DEFAULT_MESSAGE: Record<ApiErrorCode, string> = {
  VALIDATION_ERROR: 'اطلاعات ارسال‌شده معتبر نیست.',
  UNAUTHORIZED: 'لطفاً وارد حساب کاربری خود شوید.',
  FORBIDDEN: 'شما به این بخش دسترسی ندارید.',
  NOT_FOUND: 'مورد درخواستی پیدا نشد.',
  CONFLICT: 'این عملیات با وضعیت فعلی سازگار نیست.',
  RATE_LIMITED: 'تعداد درخواست‌ها زیاد است. کمی بعد دوباره تلاش کنید.',
  OUT_OF_STOCK: 'موجودی کافی نیست.',
  PAYMENT_FAILED: 'پرداخت ناموفق بود.',
  UPLOAD_FAILED: 'بارگذاری فایل ناموفق بود.',
  INTERNAL_ERROR: 'خطای غیرمنتظره‌ای رخ داد. لطفاً دوباره تلاش کنید.',
}

/** Business error that is safe to show to the client. */
export class AppError extends Error {
  readonly status: number

  constructor(
    readonly code: ApiErrorCode,
    message?: string,
    readonly fields?: Record<string, string>,
  ) {
    super(message ?? DEFAULT_MESSAGE[code])
    this.name = 'AppError'
    this.status = STATUS_BY_CODE[code]
  }
}

export function ok<T>(data: T): ApiSuccess<T> {
  return { data }
}

export function paginated<T>(data: T[], meta: PaginationMeta): ApiSuccess<T[], PaginationMeta> {
  return { data, meta }
}

export function toApiError(error: unknown): { status: number, body: ApiError } {
  if (error instanceof AppError) {
    return { status: error.status, body: { error: { code: error.code, message: error.message, fields: error.fields } } }
  }
  if (error instanceof ZodError) {
    const fields: Record<string, string> = {}
    for (const issue of error.issues) {
      const path = issue.path.join('.') || '_'
      fields[path] ??= issue.message
    }
    return { status: 422, body: { error: { code: 'VALIDATION_ERROR', message: DEFAULT_MESSAGE.VALIDATION_ERROR, fields } } }
  }
  // h3 errors such as 404 from createError, or a malformed JSON body
  const statusCode = (error as { statusCode?: number })?.statusCode
  if (statusCode === 404) return { status: 404, body: { error: { code: 'NOT_FOUND', message: DEFAULT_MESSAGE.NOT_FOUND } } }
  if (statusCode && statusCode >= 400 && statusCode < 500) {
    return { status: statusCode, body: { error: { code: 'VALIDATION_ERROR', message: DEFAULT_MESSAGE.VALIDATION_ERROR } } }
  }
  return { status: 500, body: { error: { code: 'INTERNAL_ERROR', message: DEFAULT_MESSAGE.INTERNAL_ERROR } } }
}

/**
 * Wraps an API route so every failure returns the standard `{ error }` shape
 * and unexpected errors are logged server-side, never leaked to the client.
 */
export function defineApiHandler<T>(handler: (event: H3Event<EventHandlerRequest>) => T | Promise<T>) {
  return defineEventHandler(async (event) => {
    try {
      return await handler(event)
    } catch (error) {
      const { status, body } = toApiError(error)
      if (status >= 500) console.error(`[api] ${event.method} ${event.path}`, error)
      setResponseStatus(event, status)
      return body
    }
  })
}

// Parse with Zod directly (not h3's readValidatedBody, which wraps the ZodError) so
// validation failures keep their per-field messages.
export async function parseBody<T>(event: H3Event, schema: ZodType<T>): Promise<T> {
  return schema.parse(await readBody(event))
}

export function parseQuery<T>(event: H3Event, schema: ZodType<T>): T {
  return schema.parse(getQuery(event))
}

export function parseIntParam(event: H3Event, name: string): number {
  const value = Number(getRouterParam(event, name))
  if (!Number.isInteger(value) || value <= 0) throw new AppError('NOT_FOUND')
  return value
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function parseUuidParam(event: H3Event, name: string): string {
  const value = getRouterParam(event, name) ?? ''
  if (!UUID_PATTERN.test(value)) throw new AppError('NOT_FOUND')
  return value
}
