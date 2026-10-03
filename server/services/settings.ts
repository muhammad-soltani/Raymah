import type { StoreSettingsInput } from '#shared/schemas/admin'
import { contrastRatio } from '#shared/utils/color'
import { settings } from '../db/schema'
import { AppError } from '../utils/api'
import { useAppContext } from '../utils/context'
import { getStoreConfig, invalidateStoreConfig } from '../utils/store-config'

/** Buttons put white text on the primary color, so it must stay readable (WCAG AA). */
const MIN_PRIMARY_CONTRAST = 4.5

export async function getStoreSettings() {
  return getStoreConfig()
}

/** Saves admin-editable store settings over the file defaults; takes effect immediately. */
export async function saveStoreSettings(input: StoreSettingsInput) {
  const ratio = contrastRatio(input.theme.primaryColor, '#ffffff')
  if (ratio < MIN_PRIMARY_CONTRAST) {
    const message = `رنگ اصلی برای متن سفید روی دکمه‌ها خیلی روشن است (کنتراست ${ratio.toFixed(1)}، حداقل ${MIN_PRIMARY_CONTRAST}). رنگ تیره‌تری انتخاب کنید.`
    throw new AppError('VALIDATION_ERROR', message, { 'theme.primaryColor': message })
  }
  await useAppContext().db.insert(settings).values({ key: 'store', value: input })
    .onConflictDoUpdate({ target: settings.key, set: { value: input, updatedAt: new Date() } })
  invalidateStoreConfig()
  return getStoreConfig()
}
