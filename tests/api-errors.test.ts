import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { AppError, toApiError } from '../server/utils/api'

describe('toApiError', () => {
  it('maps AppError to its status and code', () => {
    const { status, body } = toApiError(new AppError('OUT_OF_STOCK'))
    expect(status).toBe(409)
    expect(body.error.code).toBe('OUT_OF_STOCK')
    expect(body.error.message).toBeTruthy()
  })

  it('maps Zod errors to 422 with per-field messages', () => {
    const result = z.object({ phone: z.string().min(11, 'شماره نامعتبر است') }).safeParse({ phone: '09' })
    const { status, body } = toApiError(result.error)
    expect(status).toBe(422)
    expect(body.error.code).toBe('VALIDATION_ERROR')
    expect(body.error.fields).toEqual({ phone: 'شماره نامعتبر است' })
  })

  it('hides details of unexpected errors', () => {
    const { status, body } = toApiError(new Error('connection string leaked: postgres://secret'))
    expect(status).toBe(500)
    expect(body.error.code).toBe('INTERNAL_ERROR')
    expect(JSON.stringify(body)).not.toContain('secret')
  })
})
