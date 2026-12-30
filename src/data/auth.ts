/**
 * Local access lock. It stops someone who picks up the device from opening the app.
 * It is not server-side security and it does not encrypt the database.
 */
import { AppError } from '../domain/errors'
import { db, type AuthRecord } from './db'

/** OWASP's current recommendation for PBKDF2-HMAC-SHA-256. */
export const PBKDF2_ITERATIONS = 600_000
export const MIN_PASSWORD = 6
const RECOVERY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

const toB64 = (b: Uint8Array) => btoa(String.fromCharCode(...b))
const fromB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))

async function derive(secret: string, saltB64: string, iterations: number): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret.normalize('NFC')), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: fromB64(saltB64), iterations }, key, 256)
  return toB64(new Uint8Array(bits))
}

const newSalt = () => toB64(crypto.getRandomValues(new Uint8Array(16)))

function sameHash(a: string, b: string): boolean {
  let diff = a.length ^ b.length
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i % (b.length || 1))
  return diff === 0
}

/** 16 symbols from 32 = 80 random bits. */
function newRecoveryCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  const s = Array.from(bytes, (b) => RECOVERY_ALPHABET[b % 32]).join('')
  return s.match(/.{4}/g)!.join('-')
}

const cleanCode = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '')

export async function getAuth(): Promise<AuthRecord | undefined> {
  return (await db.meta.get('auth')) as AuthRecord | undefined
}

function checkNew(password: string) {
  if (password.length < MIN_PASSWORD) throw new AppError(`كلمة السر قصيرة. استخدم ${MIN_PASSWORD} أحرف أو أرقام على الأقل.`)
}

async function recoveryFields(iterations: number) {
  const code = newRecoveryCode()
  const recoverySalt = newSalt()
  return { code, recoverySalt, recoveryHash: await derive(cleanCode(code), recoverySalt, iterations) }
}

/** Returns the recovery code. It is shown once and only its hash is kept. */
export async function setupPassword(password: string, iterations = PBKDF2_ITERATIONS): Promise<string> {
  checkNew(password)
  if (await getAuth()) throw new AppError('كلمة السر محددة من قبل.')
  const salt = newSalt()
  const hash = await derive(password, salt, iterations)
  const { code, recoverySalt, recoveryHash } = await recoveryFields(iterations)
  await db.meta.add({ key: 'auth', algorithm: 'PBKDF2-SHA-256', iterations, salt, hash, recoverySalt, recoveryHash, updatedAt: Date.now() })
  return code
}

export async function verifyPassword(password: string): Promise<boolean> {
  const a = await getAuth()
  return !!a && sameHash(await derive(password, a.salt, a.iterations), a.hash)
}

async function replacePassword(password: string): Promise<string> {
  checkNew(password)
  const a = (await getAuth())!
  const salt = newSalt()
  const hash = await derive(password, salt, a.iterations)
  const { code, recoverySalt, recoveryHash } = await recoveryFields(a.iterations)
  await db.meta.put({ ...a, salt, hash, recoverySalt, recoveryHash, updatedAt: Date.now() })
  return code
}

/** Changing the password also replaces the recovery code. */
export async function changePassword(current: string, next: string): Promise<string> {
  if (!(await verifyPassword(current))) throw new AppError('كلمة السر الحالية غير صحيحة.')
  return replacePassword(next)
}

export async function resetWithRecovery(code: string, next: string): Promise<string> {
  const a = await getAuth()
  if (!a || !sameHash(await derive(cleanCode(code), a.recoverySalt, a.iterations), a.recoveryHash)) throw new AppError('رمز الاسترداد غير صحيح.')
  return replacePassword(next)
}
