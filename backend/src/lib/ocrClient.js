import { env } from '../config/env.js'
import { rowsFromOverlay } from './receiptParser.js'

const OCR_SPACE_URL = 'https://api.ocr.space/parse/image'

export class OcrProviderError extends Error {
  constructor(message, status = 502, cause) {
    super(message, cause !== undefined ? { cause } : undefined)
    this.name = 'OcrProviderError'
    this.status = status
  }
}

function userFacingOcrErrorMessage(detail) {
  if (/too small/i.test(detail)) return 'This image is too small to process - try a clearer, larger photo.'
  if (/unable to recognize|file extension|file type/i.test(detail)) return 'This file could not be read as an image.'
  return 'This image could not be processed. Try a clearer photo.'
}

export async function extractText(buffer, mimeType) {
  const form = new FormData()
  form.append('apikey', env.OCR_SPACE_API_KEY)
  form.append('OCREngine', '2')
  form.append('scale', 'true')
  form.append('isOverlayRequired', 'true')
  const extension = mimeType === 'image/png' ? 'png' : mimeType === 'image/webp' ? 'webp' : 'jpg'
  form.append('file', new Blob([buffer], { type: mimeType }), `receipt.${extension}`)

  let response
  try {
    response = await fetch(OCR_SPACE_URL, { method: 'POST', body: form, signal: AbortSignal.timeout(30000) })
  } catch (err) {
    throw new OcrProviderError('Receipt processing is temporarily unavailable', 502, err)
  }

  if (!response.ok) {
    throw new OcrProviderError('Receipt processing is temporarily unavailable', 502, new Error(`OCR provider returned HTTP ${response.status}`))
  }

  const json = await response.json()
  if (json.IsErroredOnProcessing) {
    const detail = Array.isArray(json.ErrorMessage) ? json.ErrorMessage.join('; ') : json.ErrorMessage
    throw new OcrProviderError(userFacingOcrErrorMessage(detail || ''), 422, new Error(detail || 'unknown OCR.space processing error'))
  }

  const result = json.ParsedResults?.[0]
  if (!result || typeof result.ParsedText !== 'string') {
    throw new OcrProviderError('Receipt processing is temporarily unavailable', 502, new Error('OCR provider returned an unexpected response shape'))
  }

  return { rawText: rowsFromOverlay(result.TextOverlay) ?? result.ParsedText, raw: json }
}
