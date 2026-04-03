import { Link, useLocation } from 'react-router-dom'
import { TrendingUp, Layers, BarChart2, BookMarked, LogOut, User, Star } from 'lucide-react'
import type { AuthStatus } from '../types'
import { logout } from '../api'

interface Props {
  auth: AuthStatus
  onLogout: () => void
}

export default function Header({ auth, onLogout }: Props) {
  const loc = useLocation()
  const path = loc.pathname

  async function handleLogout() {
    await logout()
    onLogout()
  }

  const navItem = (to: string, label: string, Icon: React.ElementType) => {
    const active = to === '/' ? path === '/' : path.startsWith(to)
    return (
      <Link to={to}
        className={`flex items-center gap-2 px-4 py-4 text-sm font-medium transition-colors border-b-2 ${
          active ? 'border-accent-blue text-text-primary' : 'border-transparent text-text-secondary hover:text-text-primary'
        }`}>
        <Icon size={14} />
        {label}
      </Link>
    )
  }

  return (
    <header className="border-b border-bg-border bg-bg-secondary sticky top-0 z-50">
      <div className="max-w-[1600px] mx-auto px-4">
        <div className="flex items-center justify-between h-14">
          {/* Logo */}
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 bg-accent-blue/20 rounded-lg flex items-center justify-center">
              <TrendingUp size={15} className="text-accent-blue" />
            </div>
            <span className="font-semibold text-text-primary tracking-tight">
              Upstox<span className="text-accent-blue">Pro</span>
            </span>
            <span className="text-bg-border text-lg hidden sm:inline">|</span>
            <span className="text-text-muted text-xs hidden sm:inline">NSE · BSE</span>
          </div>

          {/* Nav */}
          <nav className="flex items-center gap-1">
            {navItem('/', 'Portfolio', Layers)}
            {navItem('/research', 'Research', BarChart2)}
            {navItem('/decisions', 'Decisions', BookMarked)}
            <Link to="/watchlist"
              className={`flex items-center gap-2 px-4 py-4 text-sm font-medium transition-colors border-b-2 ${
                path === '/watchlist' ? 'border-accent-yellow text-text-primary' : 'border-transparent text-text-secondary hover:text-text-primary'
              }`}>
              <Star size={14} fill={path === '/watchlist' ? 'currentColor' : 'none'} className={path === '/watchlist' ? 'text-accent-yellow' : ''} />
              Watchlist
            </Link>
          </nav>

          {/* User */}
          <div className="flex items-center gap-4">
            {auth.user_name && (
              <div className="hidden sm:flex items-center gap-2 text-sm">
                <div className="w-7 h-7 rounded-full bg-accent-purple/20 flex items-center justify-center">
                  <User size={12} className="text-accent-purple" />
                </div>
                <div>
                  <div className="text-text-primary text-xs font-medium">{auth.user_name}</div>
                  <div className="text-text-muted text-xs">{auth.user_id}</div>
                </div>
              </div>
            )}
            <button
              onClick={handleLogout}
              className="flex items-center gap-1.5 text-text-muted hover:text-accent-red transition-colors text-xs px-2 py-1.5 rounded-lg hover:bg-accent-red/10"
            >
              <LogOut size={13} />
              <span className="hidden sm:inline">Logout</span>
            </button>
          </div>
        </div>
      </div>
    </header>
  )
}
