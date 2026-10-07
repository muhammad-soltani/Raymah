/**
 * Every permission the platform checks. Roles are DB rows that grant a subset of these;
 * adding a role (e.g. ProductManager) needs no code change. The DB `permissions` table
 * is synced from this list on startup.
 */
export const PERMISSIONS = {
  'admin.access': 'ورود به پنل مدیریت',
  'product.manage': 'مدیریت محصولات',
  'category.manage': 'مدیریت دسته‌بندی‌ها',
  'order.view': 'مشاهده سفارش‌ها',
  'order.manage': 'مدیریت سفارش‌ها',
  'review.moderate': 'بررسی نظرات',
  'blog.manage': 'مدیریت وبلاگ و صفحات',
  'media.manage': 'مدیریت رسانه',
  'user.view': 'مشاهده کاربران',
  'user.manage': 'مدیریت کاربران',
  'report.view': 'مشاهده گزارش‌ها',
  'settings.manage': 'مدیریت تنظیمات',
  'role.manage': 'مدیریت نقش‌ها و دسترسی‌ها',
  'contact.manage': 'مدیریت پیام‌های تماس',
  'discount.manage': 'مدیریت کدهای تخفیف',
} as const

export type Permission = keyof typeof PERMISSIONS

export const ALL_PERMISSIONS = Object.keys(PERMISSIONS) as Permission[]

/** Built-in roles. `admin` always receives every permission. */
export const SYSTEM_ROLES = {
  user: { name: 'کاربر', permissions: [] as Permission[] },
  admin: { name: 'مدیر', permissions: ALL_PERMISSIONS },
} as const

export type SystemRole = keyof typeof SYSTEM_ROLES
