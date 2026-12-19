import React, { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { Printer } from 'lucide-react'
import { Modal } from './Modal'

export function QRCodeModal({ open, onClose, title, code, qrValue, subtitle }) {
  const [dataUrl, setDataUrl] = useState('')

  useEffect(() => {
    if (!open || !qrValue) return
    QRCode.toDataURL(qrValue, {
      width: 260,
      margin: 2,
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then(setDataUrl)
      .catch(() => setDataUrl(''))
  }, [open, qrValue])

  const handlePrint = () => {
    const win = window.open('', '_blank', 'width=420,height=520')
    if (!win) {
      window.print()
      return
    }
    win.document.write(`
      <!doctype html>
      <html>
        <head>
          <title>QR Label - ${code}</title>
          <style>
            body { font-family: Arial, sans-serif; display: flex; justify-content: center; padding: 24px; }
            .label { border: 2px solid #0f172a; border-radius: 8px; padding: 18px; text-align: center; width: 260px; }
            .brand { font-size: 11px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: #0f766e; }
            .title { font-size: 15px; font-weight: 700; margin: 6px 0 2px; color: #0f172a; }
            .sub { font-size: 12px; color: #475569; margin-bottom: 10px; }
            .code { font-family: monospace; font-size: 13px; font-weight: 700; margin-top: 8px; }
            img { width: 200px; height: 200px; }
          </style>
        </head>
        <body>
          <div class="label">
            <div class="brand">Learn O Bots</div>
            <div class="title">${escapeHtml(title)}</div>
            <div class="sub">${escapeHtml(subtitle || '')}</div>
            <img src="${dataUrl}" alt="QR Code" />
            <div class="code">${escapeHtml(code)}</div>
          </div>
          <script>window.onload = () => { window.print(); }</script>
        </body>
      </html>
    `)
    win.document.close()
  }

  return (
    <Modal open={open} onClose={onClose} title="Printable QR Label" subtitle={subtitle} maxWidth="max-w-sm">
      <div className="flex flex-col items-center text-center">
        <div className="border border-slate-200 rounded-xl p-5 bg-slate-50 w-full flex flex-col items-center">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-teal-700">
            Learn O Bots Asset Tag
          </span>
          <p className="text-sm font-semibold text-slate-900 mt-1">{title}</p>
          {dataUrl ? (
            <img src={dataUrl} alt={`QR Code for ${code}`} className="w-48 h-48 my-3 rounded border border-slate-200 bg-white p-1" />
          ) : (
            <div className="w-48 h-48 my-3 bg-slate-200 animate-pulse rounded" />
          )}
          <code className="text-xs font-mono font-semibold text-slate-800 bg-white px-2.5 py-1 rounded border border-slate-200">
            {qrValue}
          </code>
        </div>
        <div className="mt-5 flex items-center justify-end gap-2 w-full">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
          >
            Close
          </button>
          <button
            type="button"
            onClick={handlePrint}
            disabled={!dataUrl}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg disabled:opacity-50"
          >
            <Printer className="w-4 h-4" />
            Print Label
          </button>
        </div>
      </div>
    </Modal>
  )
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}
