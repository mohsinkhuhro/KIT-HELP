import React, { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import jsQR from 'jsqr'
import { Camera, Search, AlertCircle } from 'lucide-react'
import { Modal } from './Modal'
import { apiRequest } from '../../api/client'
import { useNetwork } from '../../context/NetworkContext'

export function QRScannerModal({ open, onClose }) {
  const videoRef = useRef(null)
  const canvasRef = useRef(null)
  const streamRef = useRef(null)
  const animRef = useRef(null)
  const navigate = useNavigate()
  const { isOnline } = useNetwork()

  const [cameraState, setCameraState] = useState('idle') // idle | requesting | active | denied | unsupported
  const [manualCode, setManualCode] = useState('')
  const [lookupError, setLookupError] = useState('')
  const [lookingUp, setLookingUp] = useState(false)

  const stopCamera = () => {
    if (animRef.current) {
      cancelAnimationFrame(animRef.current)
      animRef.current = null
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop())
      streamRef.current = null
    }
  }

  const resolveCode = async (codeValue) => {
    const trimmed = String(codeValue || '').trim()
    if (!trimmed) return
    if (!isOnline) {
      setLookupError('You are offline. Reconnect to look up scanned QR codes.')
      return
    }
    setLookingUp(true)
    setLookupError('')
    try {
      const res = await apiRequest(`/api/inventory/qr/${encodeURIComponent(trimmed)}`)
      stopCamera()
      onClose()
      navigate(res.data.route)
    } catch (err) {
      setLookupError(err.message || 'Unrecognized QR code or asset ID.')
    } finally {
      setLookingUp(false)
    }
  }

  useEffect(() => {
    if (!open) {
      stopCamera()
      setCameraState('idle')
      setLookupError('')
      return undefined
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraState('unsupported')
      return undefined
    }

    let cancelled = false
    setCameraState('requesting')

    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: 'environment' } })
      .then((stream) => {
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop())
          return
        }
        streamRef.current = stream
        setCameraState('active')
        if (videoRef.current) {
          videoRef.current.srcObject = stream
          videoRef.current.setAttribute('playsinline', 'true')
          videoRef.current.play().catch(() => {})
        }

        const scanFrame = () => {
          if (cancelled) return
          const video = videoRef.current
          const canvas = canvasRef.current
          if (video && canvas && video.readyState === video.HAVE_ENOUGH_DATA) {
            canvas.height = video.videoHeight
            canvas.width = video.videoWidth
            const ctx = canvas.getContext('2d', { willReadFrequently: true })
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
            const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height)
            const code = jsQR(imageData.data, imageData.width, imageData.height, {
              inversionAttempts: 'dontInvert',
            })
            if (code && code.data) {
              resolveCode(code.data)
              return
            }
          }
          animRef.current = requestAnimationFrame(scanFrame)
        }
        animRef.current = requestAnimationFrame(scanFrame)
      })
      .catch(() => {
        if (!cancelled) {
          setCameraState('denied')
        }
      })

    return () => {
      cancelled = true
      stopCamera()
    }
  }, [open])

  const handleManualSubmit = (e) => {
    e.preventDefault()
    resolveCode(manualCode)
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Scan QR Code"
      subtitle="Scan a physical kit or unit QR label, or enter its code manually."
      maxWidth="max-w-md"
    >
      <div className="space-y-4">
        {cameraState === 'active' || cameraState === 'requesting' ? (
          <div className="relative rounded-xl overflow-hidden bg-slate-950 aspect-video flex items-center justify-center border border-slate-200">
            <video ref={videoRef} className="w-full h-full object-cover" muted />
            <canvas ref={canvasRef} className="hidden" />
            {cameraState === 'requesting' && (
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-900/80 text-white text-sm gap-2">
                <Camera className="w-6 h-6 animate-pulse" />
                <span>Requesting camera permission...</span>
              </div>
            )}
            <div className="pointer-events-none absolute inset-6 border-2 border-teal-400/80 rounded-lg" />
          </div>
        ) : (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 flex items-start gap-3">
            <Camera className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <p className="font-medium">
                {cameraState === 'denied'
                  ? 'Camera permission was denied or no camera was detected.'
                  : 'Camera scanning is not available in this browser context.'}
              </p>
              <p className="text-xs text-amber-800 mt-1">
                Use the manual code lookup below (e.g. <code>KIT-0001</code>, <code>UNT-0001</code>, or <code>LOB:KIT:KIT-0001</code>).
              </p>
            </div>
          </div>
        )}

        {lookupError && (
          <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-800 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{lookupError}</span>
          </div>
        )}

        <form onSubmit={handleManualSubmit} className="space-y-2">
          <label htmlFor="manual-qr-input" className="block text-xs font-medium text-slate-700">
            Manual Asset Code / QR Lookup
          </label>
          <div className="flex gap-2">
            <input
              id="manual-qr-input"
              type="text"
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
              placeholder="e.g. KIT-0001, UNT-0001, ITM-0001"
              className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
            />
            <button
              type="submit"
              disabled={lookingUp || !manualCode.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-teal-700 text-white text-sm font-medium hover:bg-teal-800 disabled:opacity-50"
            >
              <Search className="w-4 h-4" />
              {lookingUp ? 'Finding...' : 'Open'}
            </button>
          </div>
        </form>
      </div>
    </Modal>
  )
}
