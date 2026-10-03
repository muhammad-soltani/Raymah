/** SMS abstraction. Auth and business logic depend only on this interface. */
export interface SmsProvider {
  readonly name: string
  sendOtp(phone: string, code: string): Promise<void>
  sendMessage(phone: string, text: string): Promise<void>
}

export class SmsError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options)
    this.name = 'SmsError'
  }
}
