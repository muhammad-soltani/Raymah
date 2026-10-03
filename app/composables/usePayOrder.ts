import type { ApiSuccess } from '#shared/types/api'
import type { CheckoutResult } from '#shared/types/commerce'

/** "Pay now" for an order still awaiting payment: starts a new gateway attempt. */
export function usePayOrder() {
  const toast = useToast()
  const paying = ref(false)

  async function pay(orderId: string) {
    paying.value = true
    try {
      const res = await $fetch<ApiSuccess<CheckoutResult>>(`/api/v1/orders/${orderId}/pay`, { method: 'POST' })
      window.location.href = res.data.redirectUrl
    } catch (error) {
      toast.error(parseApiError(error).message)
      paying.value = false
    }
  }

  return { pay, paying }
}
