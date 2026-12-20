import React from 'react'
import { NavLink } from 'react-router-dom'
import { Boxes, ClipboardList, House, Package, ScanLine } from 'lucide-react'

const links = [
  ['/', 'Home', House],
  ['/inventory', 'Inventory', Package],
  [null, 'Scan', ScanLine],
  ['/kits', 'Kits', Boxes],
  ['/requests', 'Requests', ClipboardList],
]

export function BottomNav({ online, onScan }) {
  return (
    <nav aria-label="Quick navigation" className="bottom-nav lg:hidden no-print">
      {links.map(([path, label, Icon]) => path ? (
        <NavLink key={path} to={path} end={path === '/'}>
          <Icon size={22} aria-hidden />{label}
        </NavLink>
      ) : (
        <button key={label} type="button" aria-label="Scan QR" onClick={onScan} disabled={!online}>
          <span><Icon size={25} /></span>{label}
        </button>
      ))}
    </nav>
  )
}
