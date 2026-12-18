import crypto from 'node:crypto'

const SCRYPT_KEYLEN = 64
const SCRYPT_COST = 16384

export function hashPassword(password) {
  return new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(16).toString('hex')
    crypto.scrypt(password, salt, SCRYPT_KEYLEN, { N: SCRYPT_COST, r: 8, p: 1 }, (err, derivedKey) => {
      if (err) return reject(err)
      resolve(`scrypt$${salt}$${derivedKey.toString('hex')}`)
    })
  })
}

export function verifyPassword(password, storedHash) {
  return new Promise((resolve, reject) => {
    if (!storedHash || typeof storedHash !== 'string') return resolve(false)
    const parts = storedHash.split('$')
    if (parts.length !== 3 || parts[0] !== 'scrypt') return resolve(false)
    const [, salt, hashHex] = parts
    const expectedBuffer = Buffer.from(hashHex, 'hex')
    crypto.scrypt(password, salt, SCRYPT_KEYLEN, { N: SCRYPT_COST, r: 8, p: 1 }, (err, derivedKey) => {
      if (err) return reject(err)
      if (derivedKey.length !== expectedBuffer.length) return resolve(false)
      resolve(crypto.timingSafeEqual(derivedKey, expectedBuffer))
    })
  })
}

export function generateRandomToken(bytes = 32) {
  return crypto.randomBytes(bytes).toString('hex')
}

export function sha256(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex')
}
