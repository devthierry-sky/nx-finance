import { randomBytes, scrypt as scryptCallback, scryptSync, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'

const scrypt = promisify(scryptCallback)
const KEY_LENGTH = 64
const SCRYPT_OPTIONS = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }
const DUMMY_SALT = Buffer.alloc(16, 0x6d)
const DUMMY_HASH = scryptSync('invalid-account-password-check', DUMMY_SALT, KEY_LENGTH, SCRYPT_OPTIONS)

export async function hashPassword(password) {
  if (typeof password !== 'string' || password.length < 12 || password.length > 128) {
    throw new RangeError('Password must be between 12 and 128 characters')
  }

  const salt = randomBytes(16)
  const key = await scrypt(password, salt, KEY_LENGTH, SCRYPT_OPTIONS)
  return `scrypt$16384$8$1$${salt.toString('base64url')}$${Buffer.from(key).toString('base64url')}`
}

export async function verifyPassword(password, encodedHash) {
  if (typeof password !== 'string') return false

  let salt = DUMMY_SALT
  let expected = DUMMY_HASH
  let storedHashIsValid = false
  if (typeof encodedHash === 'string') {
    const parts = encodedHash.split('$')
    if (parts.length === 6 && parts[0] === 'scrypt' && parts[1] === '16384' && parts[2] === '8' && parts[3] === '1') {
      try {
        const decodedSalt = Buffer.from(parts[4], 'base64url')
        const decodedHash = Buffer.from(parts[5], 'base64url')
        if (decodedSalt.length === 16 && decodedHash.length === KEY_LENGTH) {
          salt = decodedSalt
          expected = decodedHash
          storedHashIsValid = true
        }
      } catch {
        // Invalid stored formats use the dummy hash path.
      }
    }
  }

  const actual = await scrypt(password, salt, KEY_LENGTH, SCRYPT_OPTIONS)
  return storedHashIsValid && timingSafeEqual(Buffer.from(actual), expected)
}
