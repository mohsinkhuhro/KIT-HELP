import React, { useEffect, useState } from 'react'
import { Download, Share, X } from 'lucide-react'
import { useNetwork } from '../../context/NetworkContext'

const dismissKey = 'lob.install.snoozedUntil'
const standalone = window.matchMedia('(display-mode: standalone)')
const iosSafari = (/iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) &&
  /Version\/.*Safari/.test(navigator.userAgent)

function isSnoozed() {
  try { return Number(localStorage.getItem(dismissKey)) > Date.now() }
  catch { return false }
}

export function InstallCard() {
  const { canInstallPwa, triggerInstall, isOnline } = useNetwork()
  const [hidden, setHidden] = useState(isSnoozed)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    const timer = setTimeout(() => setReady(true), 4000)
    const installed = () => setHidden(true)
    window.addEventListener('appinstalled', installed)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('appinstalled', installed)
    }
  }, [])

  function dismiss() {
    setHidden(true)
    try { localStorage.setItem(dismissKey, String(Date.now() + 7 * 86400000)) }
    catch { /* Private browsing can limit storage. */ }
  }

  if (!ready || hidden || !isOnline || standalone.matches || navigator.standalone ||
      !window.isSecureContext || (!canInstallPwa && !iosSafari)) return null

  return (
    <aside aria-label="Install Learn O Bots" className="install-card no-print">
      <div className="flex items-center gap-3">
        <img src="/icons/icon.svg" alt="" className="size-11 rounded-xl" />
        <div className="flex-1">
          <h2 className="font-extrabold">Install Learn O Bots</h2>
          <p className="text-xs leading-5 text-slate-600">Open your inventory from your home screen.</p>
        </div>
        <button aria-label="Dismiss installation" className="size-11 grid place-items-center -mr-2" onClick={dismiss}><X size={18} /></button>
      </div>
      <div className="flex items-center gap-2 mt-3 text-sm">
        {canInstallPwa ? (
          <button onClick={() => { dismiss(); triggerInstall() }} className="install-action">
            <Download size={17} /> Install app
          </button>
        ) : (
          <p className="flex-1 text-xs">Tap <Share size={16} className="inline" /> Share, then <strong>Add to Home Screen</strong>.</p>
        )}
        <button onClick={dismiss} className="px-3 min-h-11 font-bold">Not now</button>
      </div>
    </aside>
  )
}
