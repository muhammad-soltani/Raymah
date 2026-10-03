import { createLocalStorage } from './local'
import type { StorageDriver } from './types'

export function createStorage(config: { uploadDir: string }): StorageDriver {
  return createLocalStorage(config.uploadDir)
}

export type { StorageDriver } from './types'
export { STORAGE_KEY_PATTERN } from './types'
