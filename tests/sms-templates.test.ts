import { describe, expect, it } from 'vitest'
import { renderSmsTemplate, SMS_TEMPLATE_KEYS, SMS_TEMPLATES } from '../shared/utils/sms-templates'

describe('SMS templates', () => {
  it('fills the store name and values in order', () => {
    expect(renderSmsTemplate('order_shipped', 'رایماه', ['100023', 'TRK-9'])).toBe('رایماه\nسفارش 100023 ارسال شد.\nکد رهگیری مرسوله: TRK-9')
  })

  it('declares exactly the placeholders each text uses', () => {
    for (const key of SMS_TEMPLATE_KEYS) {
      const used = [...SMS_TEMPLATES[key].text.matchAll(/\{(\d)\}/g)].map(m => Number(m[1]))
      expect(new Set(used).size, key).toBe(SMS_TEMPLATES[key].params.length)
      expect(Math.max(...used), key).toBe(SMS_TEMPLATES[key].params.length - 1)
    }
  })
})
