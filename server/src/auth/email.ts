import { randomInt, createHmac, timingSafeEqual } from 'node:crypto'
import { HttpError } from '../shared/http-error.js'

function getOtpKey() {
  const key = process.env.OTP_HMAC_KEY
  if (!key || Buffer.byteLength(key, 'utf8') < 32)
    throw new HttpError(503, 'OTP_NOT_CONFIGURED', 'Email verification is not configured yet.')
  return key
}

export function makeOneTimeCode() {
  const digits = 6
  const code = randomInt(0, 10 ** digits)
    .toString()
    .padStart(digits, '0')
  const codeHash = createHmac('sha256', getOtpKey()).update(code).digest('hex')
  return { code, codeHash }
}

export function matchesOneTimeCode(code: string, expectedHash: string) {
  const codeHash = createHmac('sha256', getOtpKey()).update(code).digest()
  const expected = Buffer.from(expectedHash, 'hex')
  return codeHash.length === expected.length && timingSafeEqual(codeHash, expected)
}

export async function sendVerificationCode(
  email: string,
  code: string,
  purpose: 'password reset' | 'account deletion',
) {
  const apiKey = process.env.BREVO_API_KEY
  const senderEmail = process.env.BREVO_SENDER_EMAIL
  if (!apiKey || !senderEmail)
    throw new HttpError(503, 'EMAIL_NOT_CONFIGURED', 'Email delivery is not configured yet.')
  const response = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': apiKey, 'Content-Type': 'application/json', accept: 'application/json' },
    signal: AbortSignal.timeout(8_000),
    body: JSON.stringify({
      sender: { email: senderEmail, name: 'CloudBox' },
      to: [{ email }],
      subject:
        purpose === 'password reset'
          ? 'Reset your CloudBox password'
          : 'Confirm CloudBox account deletion',
      textContent: `Your CloudBox ${purpose} code is ${code}. It expires in 10 minutes. If you did not request this, you can ignore this email.`,
    }),
  })
  if (!response.ok) throw new Error('Transactional email delivery failed')
}
