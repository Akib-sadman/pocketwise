import { createClient } from '@supabase/supabase-js'
import { env } from '../config/env.js'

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
  const { error } = await client().storage.from(BUCKET).upload(path, buffer, { contentType: mimeType, upsert: false })
  if (error) throw new ReceiptStorageError('Could not store the receipt image', error)
}

export async function getSignedUrl(path, expiresInSeconds = 600) {
  const { data, error } = await client().storage.from(BUCKET).createSignedUrl(path, expiresInSeconds)
  if (error) throw new ReceiptStorageError('Could not create a link to view the receipt image', error)
  return data.signedUrl
}

export async function deleteReceiptImage(path) {
  const { error } = await client().storage.from(BUCKET).remove([path])
  if (error) throw new ReceiptStorageError('Could not delete the receipt image', error)
}

export async function deleteReceiptImages(paths) {
  if (!paths || paths.length === 0) return
  const { error } = await client().storage.from(BUCKET).remove(paths)
  if (error) throw new ReceiptStorageError('Could not delete receipt images', error)
}
