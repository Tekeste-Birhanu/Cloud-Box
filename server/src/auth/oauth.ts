import * as oidc from 'openid-client'
import { createAccountWithStarterFolder } from '../accounts/create-account.js'
import { prisma } from '../config/database.js'
import { HttpError } from '../shared/http-error.js'
import { destroySession, regenerateSession } from './session.js'
import type { Request, Response } from 'express'

let configPromise: Promise<oidc.Configuration> | undefined

function getGoogleConfig() {
  const clientId = process.env.GOOGLE_CLIENT_ID
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET
  if (!clientId || !clientSecret)
    throw new HttpError(503, 'GOOGLE_NOT_CONFIGURED', 'Google sign-in is not configured yet.')
  configPromise ??= oidc.discovery(new URL('https://accounts.google.com'), clientId, clientSecret)
  return configPromise
}

function callbackUri() {
  return (
    process.env.GOOGLE_REDIRECT_URI ??
    `${(process.env.APP_ORIGIN ?? 'http://localhost:5173').replace(/\/$/u, '')}/api/auth/google/callback`
  )
}

export async function beginGoogle(
  req: Request,
  res: Response,
  purpose: 'login' | 'link',
  accountId?: string,
) {
  const config = await getGoogleConfig()
  const state = oidc.randomState()
  const nonce = oidc.randomNonce()
  const codeVerifier = oidc.randomPKCECodeVerifier()
  const challenge = await oidc.calculatePKCECodeChallenge(codeVerifier)
  req.session.oauth = { state, nonce, codeVerifier, purpose, ...(accountId ? { accountId } : {}) }
  await new Promise<void>((resolve, reject) =>
    req.session.save((error) => (error ? reject(error) : resolve())),
  )
  const authorizationUrl = oidc.buildAuthorizationUrl(config, {
    redirect_uri: callbackUri(),
    scope: 'openid email profile',
    state,
    nonce,
    code_challenge: challenge,
    code_challenge_method: 'S256',
  })
  if (purpose === 'link') return res.json({ authorizationUrl: authorizationUrl.href })
  return res.redirect(302, authorizationUrl.href)
}

export async function completeGoogle(req: Request, res: Response) {
  const flow = req.session.oauth
  if (!flow) return res.redirect('/sign-in?error=google-expired')
  delete req.session.oauth
  await new Promise<void>((resolve, reject) =>
    req.session.save((error) => (error ? reject(error) : resolve())),
  )

  try {
    const config = await getGoogleConfig()
    const callbackUrl = new URL(
      `${callbackUri()}${req.originalUrl.includes('?') ? req.originalUrl.slice(req.originalUrl.indexOf('?')) : ''}`,
    )
    const tokens = await oidc.authorizationCodeGrant(config, callbackUrl, {
      expectedState: flow.state,
      expectedNonce: flow.nonce,
      pkceCodeVerifier: flow.codeVerifier,
    })
    const claims = tokens.claims()
    const subject = claims?.sub
    const email = typeof claims?.email === 'string' ? claims.email.toLowerCase() : ''
    if (typeof subject !== 'string' || !email || claims?.email_verified !== true) {
      throw new HttpError(
        401,
        'GOOGLE_IDENTITY_INVALID',
        'Google could not verify this account. Try again or use email sign-in.',
      )
    }

    if (flow.purpose === 'link') {
      if (!flow.accountId || req.session.accountId !== flow.accountId)
        return res.redirect('/account?google=expired')
      const account = await prisma.user.findUnique({
        where: { id: flow.accountId },
        select: { id: true, googleSubject: true },
      })
      if (!account) return res.redirect('/account?google=expired')
      if (account.googleSubject && account.googleSubject !== subject)
        return res.redirect('/account?google=already-linked')
      try {
        await prisma.user.update({
          where: { id: flow.accountId },
          data: { googleSubject: subject, googleEmail: email },
        })
      } catch (error) {
        if (isUniqueConflict(error)) return res.redirect('/account?google=conflict')
        throw error
      }
      return res.redirect('/account?google=linked')
    }

    const linked = await prisma.user.findUnique({
      where: { googleSubject: subject },
      select: { id: true, email: true },
    })
    if (linked) {
      await prisma.user.update({ where: { id: linked.id }, data: { googleEmail: email } })
      await regenerateSession(req, linked.id)
      return res.redirect('/my-files')
    }
    const emailOwner = await prisma.user.findUnique({ where: { email }, select: { id: true } })
    if (emailOwner) return res.redirect('/sign-in?error=google-link-required')
    const { user } = await createAccountWithStarterFolder(prisma, {
      email,
      googleSubject: subject,
      googleEmail: email,
    })
    await regenerateSession(req, user.id)
    return res.redirect('/my-files')
  } catch (error) {
    const errorCode =
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      typeof error.code === 'string' &&
      /^[A-Z0-9_]+$/u.test(error.code)
        ? error.code
        : undefined
    console.error('Google OAuth callback failed', {
      purpose: flow.purpose,
      errorName: error instanceof Error ? error.name : 'unknown',
      ...(errorCode ? { errorCode } : {}),
    })
    return res.redirect(
      flow.purpose === 'link' ? '/account?google=error' : '/sign-in?error=google-failed',
    )
  }
}

export async function signOutGoogleSession(req: Request) {
  await destroySession(req)
}

function isUniqueConflict(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2002'
}
