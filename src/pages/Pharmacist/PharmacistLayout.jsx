import { useState } from 'react'
import UserProfileMenu from '../../components/UserProfileMenu'
import ThemeToggle from '../../components/ThemeToggle'
import NotificationBell from '../../components/NotificationBell'
import TopbarNavSearch from '../../components/TopbarNavSearch'
import PharmacistSidebar from './PharmacistSidebar'
import { pharmacistNavigation } from './pharmacistNavigation'
import { usePharmacistSettings } from './pharmacistSettingsStorage'
import '../Admin/AdminSidebar.css'
import '../Admin/AdminTopbar.css'
import '../Admin/admin.css'
import './PharmacistTopbar.css'
import './pharmacist.css'

function Icon({ children }) {
  return <svg className="branch-admin-icon" viewBox="0 0 24 24" fill="none" aria-hidden="true">{children}</svg>
}

function PharmacistLayout({ activeLabel, title, subtitle, headerAction, children }) {
  const [open, setOpen] = useState(false)
  const settings = usePharmacistSettings()
  const compactTables = settings?.dashboard?.tableDensity === 'compact'

  function handleMenuToggle() {
    if (window.innerWidth <= 1024) {
      setOpen(!open)
    } else {
      const shell = document.querySelector('.pharmacist-page') || document.querySelector('.branch-admin-page')
      if (shell) shell.classList.toggle('sidebar-collapsed')
    }
  }

  return (
    <div
      className={`branch-admin-page pharmacist-page${open ? ' branch-admin-sidebar-open' : ''}${compactTables ? ' is-compact-tables' : ''}`}
      data-table-density={compactTables ? 'compact' : 'comfortable'}
    >
      <PharmacistSidebar activeLabel={activeLabel} onNavigate={() => setOpen(false)} />

      <main className="branch-admin-main pharmacist-main">
        <header className="branch-admin-header pharmacist-header">
          <button className="branch-admin-menu" type="button" onClick={handleMenuToggle} aria-label="Toggle sidebar">
            <Icon><path d="M4 6h16M4 12h16M4 18h16" /></Icon>
          </button>
          
          <TopbarNavSearch
            items={pharmacistNavigation}
            activeLabel={activeLabel}
            placeholder="Search dashboard, pending, dispensing, reports..."
          />

          <div className="header-right-actions">
            <ThemeToggle />
            <NotificationBell role="pharmacist" path="/pharmacist/notifications" />
            <UserProfileMenu roleType="pharmacist" />
          </div>
        </header>

        {title && activeLabel !== 'Dashboard' ? (
          <section className="reference-heading-card admin-heading-card">
            <div className="reference-heading-accent" />
            <div className="admin-heading-text-wrap">
              <h1>{title}</h1>
              {subtitle ? <p>{subtitle}</p> : null}
            </div>
            {headerAction ? <div className="admin-heading-action">{headerAction}</div> : null}
          </section>
        ) : null}

        <div className={`branch-admin-content pharmacist-content${activeLabel === 'Dashboard' ? ' is-dashboard' : ''}`}>
          {children}
        </div>
      </main>
    </div>
  )
}

export default PharmacistLayout

