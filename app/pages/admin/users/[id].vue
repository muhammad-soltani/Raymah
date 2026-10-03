<script lang="ts" setup>
import type { ApiSuccess } from '#shared/types/api'
import type { AdminRole, AdminUserDetail } from '#shared/types/admin'

definePageMeta({ layout: 'admin', middleware: 'admin' })

const route = useRoute()
const toast = useToast()
const { user: me, can, refresh: refreshMe } = useAuth()

const [{ data, error }, { data: roles }] = await Promise.all([
  useFetch<ApiSuccess<AdminUserDetail>>(() => `/api/v1/admin/users/${route.params.id}`),
  useFetch<ApiSuccess<AdminRole[]>>('/api/v1/admin/roles', { key: 'admin-roles' }),
])
if (error.value || !data.value) throw createError({ statusCode: 404, fatal: true })
const u = computed(() => data.value!.data)
const isMe = computed(() => u.value.id === me.value?.id)
useSeoMeta({ title: () => u.value.name || u.value.phone, robots: 'noindex' })

const assignable = computed(() => (roles.value?.data ?? []).filter(r => r.key !== 'user'))
const selectedRoles = ref<number[]>(u.value.roles.map(r => r.id))
watch(u, v => (selectedRoles.value = v.roles.map(r => r.id)))
const busy = ref<string | null>(null)

/** All actions return the updated user. Typed as plain string URLs to keep route-type inference shallow. */
function call(url: string, method: 'PUT' | 'PATCH' | 'DELETE', body?: Record<string, unknown>) {
  return $fetch<ApiSuccess<AdminUserDetail>>(url, { method, body })
}

async function run(key: string, action: () => Promise<ApiSuccess<AdminUserDetail>>, success: string) {
  busy.value = key
  try {
    data.value = await action()
    toast.success(success)
    return true
  } catch (e) {
    toast.error(parseApiError(e).message)
    selectedRoles.value = u.value.roles.map(r => r.id)
    return false
  } finally {
    busy.value = null
  }
}

async function saveRoles() {
  const saved = await run('roles', () => call(`/api/v1/admin/users/${u.value.id}/roles`, 'PUT', { roleIds: selectedRoles.value }), 'نقش‌ها ذخیره شد.')
  if (saved && isMe.value) await refreshMe()
}

function toggleBlock() {
  const next = u.value.status === 'active' ? 'blocked' : 'active'
  if (next === 'blocked' && !confirm('این کاربر مسدود و از همه دستگاه‌ها خارج شود؟')) return
  run('status', () => call(`/api/v1/admin/users/${u.value.id}/status`, 'PATCH', { status: next }), next === 'blocked' ? 'کاربر مسدود شد.' : 'کاربر فعال شد.')
}

function signOutEverywhere() {
  run('sessions', () => call(`/api/v1/admin/users/${u.value.id}/sessions`, 'DELETE'), 'کاربر از همه دستگاه‌ها خارج شد.')
}
</script>

<template>
  <div>
    <AdminPageHeader :title="u.name || 'بدون نام'" :description="`عضو از ${formatDate(u.createdAt)}`" back="/admin/users">
      <UiBadge v-if="u.status === 'blocked'" tone="danger">مسدود</UiBadge>
    </AdminPageHeader>

    <div class="grid gap-6 xl:grid-cols-[1fr_22rem]">
      <div class="flex min-w-0 flex-col gap-6">
        <div class="grid grid-cols-2 gap-3 md:grid-cols-3">
          <ChartStatTile label="سفارش‌ها" :value="formatNumber(u.orderCount)" />
          <ChartStatTile label="مجموع خرید" :value="formatTomanCompact(u.totalSpent)" sub="تومان" />
          <ChartStatTile label="دستگاه‌های فعال" :value="formatNumber(u.activeSessions)" />
        </div>
        <UiCard>
          <h2 class="mb-3 text-sm font-medium">آخرین سفارش‌ها</h2>
          <p v-if="!u.recentOrders.length" class="py-6 text-center text-sm text-muted">سفارشی ثبت نکرده است.</p>
          <ul v-else class="divide-y divide-border">
            <li v-for="o in u.recentOrders" :key="o.id">
              <NuxtLink :to="`/admin/orders/${o.id}`" class="flex items-center gap-3 py-2.5 text-sm hover:text-primary">
                <span class="font-medium">#{{ formatNumber(o.number) }}</span>
                <span class="flex-1 text-xs text-muted">{{ formatDate(o.createdAt) }}</span>
                <CommerceOrderStatusBadge :status="o.status" />
                <span class="w-28 text-end tabular-nums">{{ formatPrice(o.total) }}</span>
              </NuxtLink>
            </li>
          </ul>
        </UiCard>
      </div>

      <div class="flex flex-col gap-6">
        <UiCard>
          <h2 class="mb-3 text-base">اطلاعات حساب</h2>
          <dl class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
            <dt class="text-muted">موبایل</dt><dd><a :href="`tel:${u.phone}`" dir="ltr" class="text-primary">{{ u.phone }}</a></dd>
            <dt class="text-muted">ایمیل</dt><dd dir="ltr" class="text-end">{{ u.email ?? '—' }}</dd>
            <dt class="text-muted">تأیید موبایل</dt><dd>{{ u.phoneVerifiedAt ? formatDate(u.phoneVerifiedAt) : 'تأیید نشده' }}</dd>
            <dt class="text-muted">رمز عبور</dt><dd>{{ u.hasPassword ? 'تعیین شده' : 'ندارد (ورود با پیامک)' }}</dd>
            <dt class="text-muted">نشانی‌ها</dt><dd>{{ formatNumber(u.addressCount) }}</dd>
          </dl>
        </UiCard>

        <UiCard v-if="can('role.manage')" class="flex flex-col gap-3">
          <h2 class="text-base">نقش‌ها</h2>
          <p class="text-xs text-muted">همه کاربران نقش «کاربر» را دارند. نقش‌های زیر دسترسی به پنل مدیریت می‌دهند.</p>
          <label v-for="r in assignable" :key="r.id" class="flex items-center gap-2 text-sm">
            <input v-model="selectedRoles" type="checkbox" :value="r.id" class="size-4 accent-(--primary)" :disabled="isMe && r.key === 'admin'">
            {{ r.name }}
            <span v-if="isMe && r.key === 'admin'" class="text-xs text-muted">(حساب خودتان)</span>
          </label>
          <UiButton size="sm" class="self-start" :loading="busy === 'roles'" @click="saveRoles">ذخیره نقش‌ها</UiButton>
        </UiCard>

        <UiCard v-if="can('user.manage')" class="flex flex-col gap-3">
          <h2 class="text-base">دسترسی</h2>
          <UiButton size="sm" variant="secondary" :loading="busy === 'sessions'" :disabled="!u.activeSessions" @click="signOutEverywhere">خروج از همه دستگاه‌ها</UiButton>
          <UiButton v-if="!isMe" size="sm" :variant="u.status === 'active' ? 'danger' : 'primary'" :loading="busy === 'status'" @click="toggleBlock">
            {{ u.status === 'active' ? 'مسدود کردن کاربر' : 'رفع مسدودی' }}
          </UiButton>
          <p class="text-xs text-muted">کاربر مسدود نمی‌تواند وارد شود یا خرید کند. سفارش‌های قبلی او حفظ می‌شود.</p>
        </UiCard>
      </div>
    </div>
  </div>
</template>
