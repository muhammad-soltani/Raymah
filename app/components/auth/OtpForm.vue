<script lang="ts" setup>
import type { ApiSuccess } from '#shared/types/api'
import type { AuthUser, OtpRequestResult } from '#shared/types/auth'

/**
 * Two-step phone verification.
 * - login:    phone → code
 * - register: phone + name → code
 * - reset:    phone → code + new password
 */
const props = defineProps<{ mode: 'login' | 'register' | 'reset' }>()
const emit = defineEmits<{ success: [user: AuthUser] }>()

const step = ref<'phone' | 'code'>('phone')
const loading = ref(false)
const formError = ref('')
const fields = ref<Record<string, string>>({})

const phone = ref('')
const firstName = ref('')
const lastName = ref('')
const code = ref('')
const password = ref('')

const resendIn = ref(0)
let timer: ReturnType<typeof setInterval> | undefined

function startCountdown(seconds: number) {
  resendIn.value = seconds
  clearInterval(timer)
  timer = setInterval(() => {
    resendIn.value = Math.max(0, resendIn.value - 1)
    if (resendIn.value === 0) clearInterval(timer)
  }, 1000)
}
onBeforeUnmount(() => clearInterval(timer))

function showError(error: unknown) {
  const parsed = parseApiError(error)
  fields.value = parsed.fields
  formError.value = Object.keys(parsed.fields).length ? '' : parsed.message
}

async function requestCode() {
  loading.value = true
  formError.value = ''
  fields.value = {}
  try {
    const res = await $fetch<ApiSuccess<OtpRequestResult>>('/api/v1/auth/otp/request', {
      method: 'POST',
      body: { phone: phone.value, purpose: props.mode === 'reset' ? 'reset_password' : 'login' },
    })
    step.value = 'code'
    code.value = ''
    startCountdown(res.data.resendIn)
  } catch (error) {
    showError(error)
  } finally {
    loading.value = false
  }
}

async function submitCode() {
  loading.value = true
  formError.value = ''
  fields.value = {}
  try {
    const res = props.mode === 'reset'
      ? await $fetch<ApiSuccess<{ user: AuthUser }>>('/api/v1/auth/password/reset', {
          method: 'POST',
          body: { phone: phone.value, code: code.value, password: password.value },
        })
      : await $fetch<ApiSuccess<{ user: AuthUser }>>('/api/v1/auth/otp/verify', {
          method: 'POST',
          body: {
            phone: phone.value,
            code: code.value,
            ...(props.mode === 'register' ? { firstName: firstName.value, lastName: lastName.value } : {}),
          },
        })
    emit('success', res.data.user)
  } catch (error) {
    showError(error)
  } finally {
    loading.value = false
  }
}

function editPhone() {
  step.value = 'phone'
  formError.value = ''
  fields.value = {}
}

const codeInput = useTemplateRef<HTMLElement>('codeField')
watch(step, async (value) => {
  if (value !== 'code') return
  await nextTick()
  codeInput.value?.querySelector('input')?.focus()
})
</script>

<template>
  <div>
    <UiAlert v-if="formError" tone="danger" class="mb-4">{{ formError }}</UiAlert>

    <form v-if="step === 'phone'" class="flex flex-col gap-4" novalidate @submit.prevent="requestCode">
      <template v-if="mode === 'register'">
        <div class="grid gap-4 sm:grid-cols-2">
          <UiInput v-model="firstName" label="نام" autocomplete="given-name" required autofocus :error="fields.firstName" />
          <UiInput v-model="lastName" label="نام خانوادگی" autocomplete="family-name" required :error="fields.lastName" />
        </div>
      </template>
      <UiInput
        v-model="phone"
        label="شماره موبایل"
        type="tel"
        inputmode="tel"
        autocomplete="tel"
        placeholder="09xxxxxxxxx"
        ltr
        required
        :autofocus="mode !== 'register'"
        :error="fields.phone"
      />
      <UiButton type="submit" size="lg" block :loading="loading">دریافت کد تأیید</UiButton>
    </form>

    <form v-else class="flex flex-col gap-4" novalidate @submit.prevent="submitCode">
      <p class="text-sm text-muted">
        کد ۵ رقمی ارسال‌شده به
        <span dir="ltr" class="font-medium text-text">{{ phone }}</span>
        را وارد کنید.
        <button type="button" class="ms-1 text-primary hover:underline" @click="editPhone">ویرایش شماره</button>
      </p>
      <div ref="codeField">
        <UiInput
          v-model="code"
          label="کد تأیید"
          inputmode="numeric"
          autocomplete="one-time-code"
          maxlength="5"
          placeholder="- - - - -"
          ltr
          required
          class="text-center tracking-[0.5em]"
          :error="fields.code"
        />
      </div>
      <UiInput
        v-if="mode === 'reset'"
        v-model="password"
        label="رمز عبور جدید"
        type="password"
        autocomplete="new-password"
        hint="حداقل ۸ کاراکتر"
        required
        :error="fields.password"
      />
      <UiButton type="submit" size="lg" block :loading="loading">
        {{ mode === 'reset' ? 'تغییر رمز و ورود' : 'تأیید و ورود' }}
      </UiButton>
      <p class="text-center text-sm text-muted" aria-live="polite">
        <template v-if="resendIn > 0">ارسال دوباره کد تا {{ formatNumber(resendIn) }} ثانیه دیگر</template>
        <button v-else type="button" class="text-primary hover:underline" :disabled="loading" @click="requestCode">
          ارسال دوباره کد
        </button>
      </p>
    </form>
  </div>
</template>
