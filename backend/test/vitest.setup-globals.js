import { vi } from 'vitest'

process.env.USE_PGLITE = 'true'
process.env.JWT_SECRET = 'test_only_secret_do_not_use_in_real_env_1234567890'
process.env.TOTP_ENCRYPTION_KEY = '10efe676f74b82be509d382d665ed73fcb3215c7aaea6fb674939bc723df9703'

vi.mock('../src/lib/emailClient.js', () => ({
  sendEmail: vi.fn().mockResolvedValue(true),
}))
