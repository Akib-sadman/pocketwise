import fs from 'fs/promises'
import nodePath from 'path'
import { fileURLToPath } from 'url'
import { createClient } from '@supabase/supabase-js'
import { env } from '../config/env.js'

// Without Supabase settings (the local `npm run dev` / `npm run app` setup), receipt images are kept on disk
// next to the local database and served back through GET /api/v1/receipts/local-image/<userId>/<file>.
export const useLocalStorage = !env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY
export const LOCAL_RECEIPTS_DIR =
  process.env.LOCAL_RECEIPTS_DIR ||
  nodePath.resolve(nodePath.dirname(fileURLToPath(import.meta.url)), '..', '..', '.local-data', 'receipts')
const LOCAL_PATH_PATTERN = /^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(jpg|png|webp)$/i
const dirnameOf = (file) => nodePath.dirname(file)

export function localFileFor(storagePath) {
  if (!LOCAL_PATH_PATTERN.test(storagePath)) return null
  return nodePath.join(LOCAL_RECEIPTS_DIR, ...storagePath.split('/'))
}

async function removeLocal(paths) {
  for (const p of paths) {
    const file = localFileFor(p)
    if (file) await fs.rm(file, { force: true })
  }
}

let _client = null
function client() {
  if (!_client) {
    _client = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
      auth: { persistSession: false },
    })
  }
  return _client
}

const BUCKET = env.SUPABASE_RECEIPTS_BUCKET

export class ReceiptStorageError extends Error {
  constructor(message, cause) {
    super(message, cause !== undefined ? { cause } : undefined)
    this.name = 'ReceiptStorageError'
    this.status = 502
  }
}

export function storagePathFor(userId, receiptId, extension) {
  return `${userId}/${receiptId}.${extension}`
}

export async function uploadReceiptImage(path, buffer, mimeType) {
  if (useLocalStorage) {
    const file = localFileFor(path)
    if (!file) throw new ReceiptStorageError('Could not store the receipt image')
    try {
      await fs.mkdir(dirnameOf(file), { recursive: true })
      await fs.writeFile(file, buffer, { flag: 'wx' })
    } catch (err) {
      throw new ReceiptStorageError('Could not store the receipt image', err)
    }
    return
  }
  const { error } = await client().storage.from(BUCKET).upload(path, buffer, { contentType: mimeType, upsert: false })
  if (error) throw new ReceiptStorageError('Could not store the receipt image', error)
}

export async function getSignedUrl(path, expiresInSeconds = 600) {
  if (useLocalStorage) return `/api/v1/receipts/local-image/${path}`
  const { data, error } = await client().storage.from(BUCKET).createSignedUrl(path, expiresInSeconds)
  if (error) throw new ReceiptStorageError('Could not create a link to view the receipt image', error)
  return data.signedUrl
}

export async function deleteReceiptImage(path) {
  if (useLocalStorage) return removeLocal([path])
  const { error } = await client().storage.from(BUCKET).remove([path])
  if (error) throw new ReceiptStorageError('Could not delete the receipt image', error)
}

export async function deleteReceiptImages(paths) {
  if (!paths || paths.length === 0) return
  if (useLocalStorage) return removeLocal(paths)
  const { error } = await client().storage.from(BUCKET).remove(paths)
  if (error) throw new ReceiptStorageError('Could not delete receipt images', error)
}
