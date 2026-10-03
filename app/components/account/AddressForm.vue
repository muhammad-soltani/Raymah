<script lang="ts" setup>
import type { ApiSuccess } from '#shared/types/api'
import type { Address } from '#shared/types/auth'

const props = defineProps<{ address?: Address | null }>()
const emit = defineEmits<{ saved: [address: Address], cancel: [] }>()

const { user } = useAuth()

const form = reactive({
  title: props.address?.title ?? 'خانه',
  recipientName: props.address?.recipientName ?? [user.value?.firstName, user.value?.lastName].filter(Boolean).join(' '),
  recipientPhone: props.address?.recipientPhone ?? user.value?.phone ?? '',
  province: props.address?.province ?? '',
  city: props.address?.city ?? '',
  postalCode: props.address?.postalCode ?? '',
  addressLine: props.address?.addressLine ?? '',
  isDefault: props.address?.isDefault ?? false,
})

const provinceOptions = IRAN_PROVINCES.map(p => ({ value: p, label: p }))
const loading = ref(false)
const formError = ref('')
const fields = ref<Record<string, string>>({})

async function submit() {
  loading.value = true
  formError.value = ''
  fields.value = {}
  try {
    const res = props.address
      ? await $fetch<ApiSuccess<Address>>(`/api/v1/users/me/addresses/${props.address.id}`, { method: 'PUT', body: form })
      : await $fetch<ApiSuccess<Address>>('/api/v1/users/me/addresses', { method: 'POST', body: form })
    emit('saved', res.data)
  } catch (error) {
    const parsed = parseApiError(error)
    fields.value = parsed.fields
    formError.value = Object.keys(parsed.fields).length ? '' : parsed.message
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <form class="flex flex-col gap-4" novalidate @submit.prevent="submit">
    <UiAlert v-if="formError" tone="danger">{{ formError }}</UiAlert>
    <UiInput v-model="form.title" label="عنوان نشانی" placeholder="مثلاً خانه یا محل کار" :error="fields.title" />
    <div class="grid gap-4 sm:grid-cols-2">
      <UiInput v-model="form.recipientName" label="نام گیرنده" autocomplete="name" :error="fields.recipientName" />
      <UiInput v-model="form.recipientPhone" label="موبایل گیرنده" type="tel" autocomplete="tel" ltr :error="fields.recipientPhone" />
      <UiSelect v-model="form.province" label="استان" placeholder="انتخاب استان" :options="provinceOptions" :error="fields.province" />
      <UiInput v-model="form.city" label="شهر" autocomplete="address-level2" :error="fields.city" />
    </div>
    <UiTextarea v-model="form.addressLine" label="نشانی کامل" autocomplete="street-address" placeholder="خیابان، کوچه، پلاک، واحد" :error="fields.addressLine" />
    <UiInput v-model="form.postalCode" label="کد پستی" inputmode="numeric" autocomplete="postal-code" maxlength="10" ltr hint="۱۰ رقم، بدون خط تیره" :error="fields.postalCode" />
    <label class="flex items-center gap-2 text-sm">
      <input v-model="form.isDefault" type="checkbox" class="size-4 accent-(--primary)">
      نشانی پیش‌فرض باشد
    </label>
    <div class="flex justify-end gap-2 pt-2">
      <UiButton variant="ghost" @click="emit('cancel')">انصراف</UiButton>
      <UiButton type="submit" :loading="loading">ذخیره نشانی</UiButton>
    </div>
  </form>
</template>
