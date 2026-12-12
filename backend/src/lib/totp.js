import crypto from 'crypto'
import { generateSecret, verify, generateURI } from 'otplib'
import QRCode from 'qrcode'
import { env } from '../config/env.js'

const ISSUER = 'Pocketwise'
const RECOVERY_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789' 
const RECOVERY_CODE_COUNT = 10

export function createTotpSecret() {
  return generateSecret()
}

const TOTP_KEY = Buffer.from(env.TOTP_ENCRYPTION_KEY, 'hex')

export function encryptTotpSecret(secret) {
  const iv = crypto.randomBytes(12) 
  const cipher = crypto.createCipheriv('aes-256-gcm', TOTP_KEY, iv)
  const ciphertext = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()])
  const authTag = cipher.getAuthTag()
  return `${iv.toString('hex')}:${authTag.toString('hex')}:${ciphertext.toString('hex')}`
}

export function decryptTotpSecret(encrypted) {
  const [ivHex, authTagHex, ciphertextHex] = encrypted.split(':')
  const decipher = crypto.createDecipheriv('aes-256-gcm', TOTP_KEY, Buffer.from(ivHex, 'hex'))
  decipher.setAuthTag(Buffer.from(authTagHex, 'hex'))
  const plaintext = Buffer.concat([decipher.update(Buffer.from(ciphertextHex, 'hex')), decipher.final()])
  return plaintext.toString('utf8')
}

export async function verifyTotpToken(secret, token) {
  if (typeof token !== 'string' || !/^\d{6}$/.test(token)) return false
  const result = await verify({ secret, token, epochTolerance: 30 })
  return result.valid
}

export async function totpQrCodeDataUrl(secret, email) {
  const uri = generateURI({ issuer: ISSUER, label: email, secret })
  return QRCode.toDataURL(uri)
}

export function generateRecoveryCodes() {
  const codes = []
  for (let i = 0; i < RECOVERY_CODE_COUNT; i++) {
    let code = ''
    for (let j = 0; j < 10; j++) {
      code += RECOVERY_CODE_ALPHABET[crypto.randomInt(RECOVERY_CODE_ALPHABET.length)]
    }
    codes.push(`${code.slice(0, 5)}-${code.slice(5)}`)
  }
  return codes
}
