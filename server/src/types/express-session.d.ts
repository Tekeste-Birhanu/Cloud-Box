import 'express-session'

declare module 'express-session' {
  interface SessionData {
    accountId?: string
    csrfToken?: string
    passwordReset?: {
      accountId: string
      codeId: string
      expiresAt: number
    }
    oauth?: {
      state: string
      codeVerifier: string
      nonce: string
      purpose: 'login' | 'link'
      accountId?: string
    }
  }
}
