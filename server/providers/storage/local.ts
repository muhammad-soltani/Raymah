import { mkdir, readFile, rm, rmdir, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { STORAGE_KEY_PATTERN, type StorageDriver } from './types'

/** Stores files under a directory (a Docker volume in production), served via /media/<key>. */
export function createLocalStorage(rootDir: string): StorageDriver {
  const root = resolve(rootDir)

  function pathFor(key: string) {
    // Keys never come from user input, but refuse anything unexpected anyway (path traversal).
    if (!STORAGE_KEY_PATTERN.test(key)) throw new Error(`Invalid storage key: ${key}`)
    return resolve(root, key)
  }

  return {
    name: 'local',
    async put(key, data) {
      const path = pathFor(key)
      await mkdir(dirname(path), { recursive: true })
      await writeFile(path, data)
    },
    async get(key) {
      try {
        return await readFile(pathFor(key))
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
        throw error
      }
    },
    async delete(key) {
      const path = pathFor(key)
      await rm(path, { force: true })
      // Drop the two-letter folder once its last file is gone (fails harmlessly if not empty).
      await rmdir(dirname(path)).catch(() => {})
    },
    url(key) {
      return `/media/${key}`
    },
  }
}
