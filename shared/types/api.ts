export type ApiErrorCode =
  | 'VALIDATION_ERROR'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'RATE_LIMITED'
  | 'OUT_OF_STOCK'
  | 'PAYMENT_FAILED'
  | 'UPLOAD_FAILED'
  | 'INTERNAL_ERROR'

export interface PaginationMeta {
  page: number
  perPage: number
  total: number
}

export interface ApiSuccess<T, M = undefined> {
  data: T
  meta?: M
}

export interface ApiError {
  error: {
    code: ApiErrorCode
    message: string
    /** Field path → message, for validation errors. */
    fields?: Record<string, string>
  }
}
