import React from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Clock, ArrowLeft } from 'lucide-react'

export function PendingApprovalPage() {
  const location = useLocation()
  const email = location.state?.email
  const justRegistered = location.state?.justRegistered

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-xl shadow-sm p-8 max-w-md w-full text-center">
        <div className="w-12 h-12 rounded-xl bg-amber-50 text-amber-700 border border-amber-200 flex items-center justify-center mx-auto mb-4">
          <Clock className="w-6 h-6" />
        </div>
        <h1 className="text-lg font-semibold text-slate-900">
          {justRegistered ? 'Registration Submitted' : 'Account Pending Approval'}
        </h1>
        <p className="text-sm text-slate-600 mt-2 leading-relaxed">
          {email ? (
            <>
              The account for <strong className="text-slate-900">{email}</strong> is awaiting approval from an
              Administrator or authorized Staff member.
            </>
          ) : (
            'Your account is currently awaiting approval from an Administrator or authorized Staff member.'
          )}
        </p>
        <p className="text-xs text-slate-500 mt-3">
          For security, unapproved accounts cannot access inventory, kits, or project records.
        </p>
        <Link
          to="/login"
          className="mt-6 inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Sign In
        </Link>
      </div>
    </div>
  )
}
