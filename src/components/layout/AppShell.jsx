import React, { useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import {
  LayoutDashboard,
  Package,
  Boxes,
  Layers,
  FolderKanban,
  ClipboardList,
  ArrowUpRight,
  ArrowDownLeft,
  Users,
  ShieldCheck,
  FileClock,
  Settings,
  UserCircle,
  LogOut,
  QrCode,
  Menu,
  X,
  WifiOff,
  Download,
} from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useNetwork } from '../../context/NetworkContext'
import { canViewAuditLog, formatDateTime, hasStaffAccess, isAdmin } from '../../utils/formatters'
import { StatusBadge } from '../common/StatusBadge'
import { QRScannerModal } from '../common/QRScannerModal'
import { BottomNav } from './BottomNav'
import { InstallCard } from './InstallCard'

function Brand() {
  return (
    <Link to="/" className="brand">
      <img width="36" height="36" src="/icons/icon.svg" alt="" />
      Learn O Bots
    </Link>
  )
}

export function AppShell() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const { pathname } = useLocation()
  useEffect(() => {
    setMobileMenuOpen(false)
    window.scrollTo(0, 0)
  }, [pathname])

  const { user, logout } = useAuth()
  const { isOnline, lastUpdatedAt, canInstallPwa, triggerInstall } = useNetwork()
  const [scannerOpen, setScannerOpen] = useState(false)

  const staff = hasStaffAccess(user)
  const admin = isAdmin(user)
  const auditAllowed = canViewAuditLog(user)

  const navSections = [
    {
      label: 'Operations',
      items: [
        { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
        { to: '/inventory', label: 'Inventory', icon: Package },
        { to: '/kits', label: 'Kits', icon: Boxes },
        { to: '/kit-templates', label: 'Kit Templates', icon: Layers },
        { to: '/projects', label: 'Current Projects', icon: FolderKanban },
        { to: '/requests', label: 'Requests', icon: ClipboardList },
      ],
    },
    ...(staff
      ? [
          {
            label: 'Store Desk',
            items: [
              { to: '/operations/checkout', label: 'Check-Out', icon: ArrowUpRight },
              { to: '/operations/checkin', label: 'Check-In', icon: ArrowDownLeft },
            ],
          },
        ]
      : []),
    ...(staff || auditAllowed || admin
      ? [
          {
            label: 'Administration',
            items: [
              ...(staff ? [{ to: '/admin/users', label: 'Users', icon: Users }] : []),
              ...(admin ? [{ to: '/admin/roles', label: 'Roles', icon: ShieldCheck }] : []),
              ...(auditAllowed ? [{ to: '/admin/audit', label: 'Audit Log', icon: FileClock }] : []),
              ...(admin ? [{ to: '/admin/settings', label: 'Settings', icon: Settings }] : []),
            ],
          },
        ]
      : []),
  ]

  const renderNavLinks = (onNavigate) => (
    <div className="space-y-6">
      {navSections.map((section) => (
        <div key={section.label}>
          <p className="px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
            {section.label}
          </p>
          <ul className="space-y-0.5">
            {section.items.map((item) => {
              const Icon = item.icon
              return (
                <li key={item.to}>
                  <NavLink
                    to={item.to}
                    end={item.end}
                    onClick={onNavigate}
                    className={({ isActive }) =>
                      `flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                        isActive
                          ? 'bg-teal-50 text-teal-800 border border-teal-200/70'
                          : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                      }`
                    }
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </NavLink>
                </li>
              )
            })}
          </ul>
        </div>
      ))}
    </div>
  )

  return (
    <div className="workspace min-h-screen bg-slate-50 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-white border-r border-slate-200 z-30 no-print">
        <div className="h-16 px-4 flex items-center gap-2.5 border-b border-slate-200">
          <Brand />
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4" aria-label="Main navigation">
          {renderNavLinks()}
        </nav>

        <div className="p-3 border-t border-slate-200 space-y-2">
          <Link
            to="/profile"
            className="flex items-center gap-2.5 p-2 rounded-lg hover:bg-slate-100 transition-colors"
          >
            <UserCircle className="w-8 h-8 text-slate-400 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-slate-900 truncate">{user?.name}</p>
              <div className="flex items-center gap-1.5 mt-0.5">
                <StatusBadge value={user?.role} className="!text-[10px] !px-1.5 !py-0" />
              </div>
            </div>
          </Link>
          <button
            type="button"
            onClick={() => logout()}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-100 transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/50"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] bg-white h-full flex flex-col shadow-xl z-10">
            <div className="h-14 px-4 flex items-center justify-between border-b border-slate-200">
              <Brand />
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                className="p-2 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto px-3 py-4" aria-label="Mobile navigation">
              {renderNavLinks(() => setMobileMenuOpen(false))}
            </nav>
            <div className="p-3 border-t border-slate-200 space-y-2">
              <Link
                to="/profile"
                onClick={() => setMobileMenuOpen(false)}
                className="flex items-center gap-2.5 p-2 rounded-lg hover:bg-slate-100"
              >
                <UserCircle className="w-7 h-7 text-slate-400" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-900 truncate">{user?.name}</p>
                  <p className="text-[11px] text-slate-500">{user?.role}</p>
                </div>
              </Link>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false)
                  logout()
                }}
                className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-100"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Wrapper */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Top Header */}
        <header className="sticky top-0 z-20 h-16 bg-white/95 backdrop-blur border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-3 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 hover:bg-slate-100"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="lg:hidden"><Brand /></div>
            <div className="hidden lg:flex items-center gap-2 text-xs text-slate-500">
              <span className={`w-2 h-2 rounded-full ${isOnline ? 'bg-emerald-500' : 'bg-amber-500'}`} />
              <span>{isOnline ? 'Connected' : 'Offline Read-Only Mode'}</span>
              {lastUpdatedAt && (
                <span className="text-slate-400 hidden md:inline">
                  · Last synced {formatDateTime(lastUpdatedAt)}
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            {canInstallPwa && (
              <button
                type="button"
                onClick={triggerInstall}
                aria-label="Install app"
                className="hidden lg:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-teal-200 bg-teal-50 text-teal-800 text-xs font-medium hover:bg-teal-100"
              >
                <Download className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Install App</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setScannerOpen(true)}
              disabled={!isOnline}
              title={!isOnline ? 'Reconnect to look up QR codes' : 'Scan or look up QR code'}
              className="hidden lg:inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-medium hover:bg-slate-50 disabled:opacity-50"
            >
              <QrCode className="w-4 h-4 text-teal-700" />
              <span>Scan QR</span>
            </button>
            <Link to="/profile" aria-label="My profile" className="avatar lg:hidden">
              {user.name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('')}
            </Link>
            <Link
              to="/profile"
              className="hidden lg:inline-flex items-center gap-2 pl-2 pr-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-700"
            >
              <span className="truncate max-w-[120px]">{user?.name}</span>
              <StatusBadge value={user?.role} />
            </Link>
          </div>
        </header>

        {/* Persistent Offline Banner */}
        {!isOnline && (
          <div
            role="alert"
            data-testid="offline-banner"
            className="bg-amber-50 border-b border-amber-300 px-4 sm:px-6 py-3 text-amber-950 no-print"
          >
            <div className="max-w-7xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-start sm:items-center gap-2.5 text-sm">
                <WifiOff className="w-4 h-4 text-amber-700 shrink-0 mt-0.5 sm:mt-0" />
                <span>
                  <strong>No internet connection.</strong> Showing last saved data. Could not refresh items.{' '}
                  <span className="font-medium">Reconnect to make changes.</span>
                </span>
              </div>
              <span className="text-xs font-medium text-amber-800 whitespace-nowrap">
                Last updated: {lastUpdatedAt ? formatDateTime(lastUpdatedAt) : 'Not cached yet'}
              </span>
            </div>
          </div>
        )}

        {/* Page Content */}
        <main className="flex-1 px-4 sm:px-6 py-6 max-w-7xl w-full mx-auto">
          <Outlet />
        </main>
      </div>

      <BottomNav online={isOnline} onScan={() => setScannerOpen(true)} />
      {pathname === '/' && !scannerOpen && !mobileMenuOpen && <InstallCard />}
      <QRScannerModal open={scannerOpen} onClose={() => setScannerOpen(false)} />
    </div>
  )
}
