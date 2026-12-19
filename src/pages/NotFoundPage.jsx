import React from 'react'
import { Link } from 'react-router-dom'
import { FileQuestion, ShieldAlert } from 'lucide-react'

export function NotFoundPage() {
  return (
    <div className="min-h-[60vh] flex items-center justify-center p-6">
      <div className="text-center max-w-md">
        <div className="w-12 h-12 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center mx-auto mb-4">
          <FileQuestion className="w-6 h-6" />
        </div>
        <h1 className="text-lg font-bold text-slate-900">Page Not Found</h1>
        <p className="text-sm text-slate-500 mt-1">
          The page or record you requested does not exist or may have been moved.
        </p>
        <Link
          to="/"
          className="mt-5 inline-flex items-center px-4 py-2 rounded-lg bg-teal-700 text-white text-sm font-medium hover:bg-teal-800"
        >
          Return to Dashboard
        </Link>
      </div>
    </div>
  )
}

export function ForbiddenPage() {
  return (
    <div className="min-h-[60vh] flex items-center justify-center p-6">
      <div className="text-center max-w-md">
        <div className="w-12 h-12 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto mb-4">
          <ShieldAlert className="w-6 h-6" />
        </div>
        <h1 className="text-lg font-bold text-slate-900">Access Restricted</h1>
        <p className="text-sm text-slate-500 mt-1">
          Your account role does not permit access to this screen. Contact an Administrator if you need elevated permissions.
        </p>
        <Link
          to="/"
          className="mt-5 inline-flex items-center px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800"
        >
          Return to Dashboard
        </Link>
      </div>
    </div>
  )
}
