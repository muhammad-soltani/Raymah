import { z } from 'zod'
import type { FakeGateway } from '~~/server/providers/payment'

/** Development only: the fake bank page reports the outcome here, then follows the returned callback URL. */
export default defineApiHandler(async (event) => {
  const fake = useAppContext().gateways.get('fake') as FakeGateway | undefined
  if (!fake) throw new AppError('NOT_FOUND')
  const { authority, success } = await parseBody(event, z.object({ authority: z.string().min(1).max(100), success: z.boolean() }))
  fake.complete(authority, success)
  const query = new URLSearchParams({ Authority: authority, Status: success ? 'OK' : 'NOK' })
  return ok({ callbackUrl: `/api/v1/payments/callback/fake?${query}` })
})
