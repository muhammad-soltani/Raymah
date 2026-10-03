import { contactInputSchema } from '#shared/schemas/content'
import { submitContactMessage } from '~~/server/services/contact'

/** Contact form. Rate-limited per IP; a hidden honeypot field filters simple bots. */
export default defineApiHandler(async (event) => {
  const input = await parseBody(event, contactInputSchema)
  const auth = await getAuth(event)
  await submitContactMessage(input, { ip: getClientIp(event), userId: auth?.user.id ?? null })
  setResponseStatus(event, 201)
  return ok(null)
})
