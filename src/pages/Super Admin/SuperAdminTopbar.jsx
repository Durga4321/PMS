import { memo, useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import UserProfileMenu from '../../components/UserProfileMenu'
import ThemeToggle from '../../components/ThemeToggle'
import { superAdminNavigation } from '../../components/superAdminNavigation'
import NotificationBell from '../../components/NotificationBell'
import TopbarNavSearch from '../../components/TopbarNavSearch'
import './SuperAdminTopbar.css'

function Icon({ children }) {
  return <svg className="super-admin-icon" viewBox="0 0 24 24" fill="none" aria-hidden="true">{children}</svg>
}

function SuperAdminTopbar({ onMenu, placeholder = 'Search dashboard, pharmacies, admins, reports...' }) {
  const location = useLocation()
  const headerRef = useRef(null)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    try { return localStorage.getItem('pms_super_admin_sidebar_collapsed') === 'true' } catch { return false }
  })

  useEffect(() => {
    const shell = headerRef.current?.closest('.super-admin-shell, .admins-page-shell, .profile-super-admin-shell')
    shell?.classList.toggle('sidebar-collapsed', sidebarCollapsed)
    try { localStorage.setItem('pms_super_admin_sidebar_collapsed', String(sidebarCollapsed)) } catch {}
  }, [sidebarCollapsed, location.pathname])

  function toggleSidebar() {
    if (window.matchMedia('(max-width: 640px)').matches) {
      onMenu?.()
      return
    }
    setSidebarCollapsed((value) => !value)
  }

  return (
    <header className="super-admin-topbar" ref={headerRef}>
      <button className="super-admin-topbar-menu" type="button" onClick={toggleSidebar} aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'} aria-expanded={!sidebarCollapsed}>
        <Icon><path d="M4 6h16M4 12h16M4 18h16" /></Icon>
      </button>

      <TopbarNavSearch
        items={superAdminNavigation}
        placeholder={placeholder}
        formClassName="super-admin-topbar-search"
        iconClassName="super-admin-icon"
        dropdownClassName="super-admin-topbar-results"
      />

      <div className="super-admin-topbar-right">
        <ThemeToggle />
        <NotificationBell role="superAdmin" path="/super-admin/notifications" className="super-admin-topbar-notification" iconClassName="super-admin-icon" />
        <UserProfileMenu roleType="super-admin" />
      </div>
    </header>
  )
}

export default memo(SuperAdminTopbar)

