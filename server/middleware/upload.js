import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import multer from 'multer'
import { AppError } from '../utils/validation.js'

const ALLOWED_MIME = new Map([
  ['image/jpeg', '.jpg'],
  ['image/png', '.png'],
  ['image/webp', '.webp'],
  ['image/gif', '.gif'],
])

function hasValidImageMagicBytes(buffer, mime) {
  if (!buffer || buffer.length < 12) return false
  if (mime === 'image/jpeg') {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff
  }
  if (mime === 'image/png') {
    return buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47
  }
  if (mime === 'image/gif') {
    return buffer.subarray(0, 3).toString('ascii') === 'GIF'
  }
  if (mime === 'image/webp') {
    return buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  }
  return false
}

export function createImageUpload(uploadDir) {
  fs.mkdirSync(uploadDir, { recursive: true })

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: 3 * 1024 * 1024, // 3MB
      files: 1,
    },
    fileFilter: (_req, file, cb) => {
      if (!ALLOWED_MIME.has(file.mimetype)) {
        return cb(new AppError(400, 'Only JPEG, PNG, WebP, and GIF images are allowed.', 'INVALID_FILE_TYPE'))
      }
      cb(null, true)
    },
  })

  function persistValidatedImage(req, _res, next) {
    if (!req.file) return next()
    if (!hasValidImageMagicBytes(req.file.buffer, req.file.mimetype)) {
      return next(new AppError(400, 'Uploaded file content does not match a valid image format.', 'INVALID_IMAGE_CONTENT'))
    }
    const ext = ALLOWED_MIME.get(req.file.mimetype)
    const filename = `${crypto.randomUUID()}${ext}`
    const fullPath = path.join(uploadDir, filename)
    fs.writeFileSync(fullPath, req.file.buffer)
    req.savedImageUrl = `/uploads/${filename}`
    next()
  }

  return {
    singleImage: [upload.single('image'), persistValidatedImage],
  }
}
