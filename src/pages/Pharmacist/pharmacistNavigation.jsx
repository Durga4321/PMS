import SidebarIcon from '../../components/SidebarIcon'

const item = (label, path, iconName, color) => ({
  label,
  path,
  icon: <SidebarIcon name={iconName} />,
  iconName,
  color,
})

export const pharmacistNavigation = [
  item('Dashboard', '/pharmacist/dashboard', 'dashboard', 'blue'),
  item('Dispensing', '/pharmacist/dispensing', 'clipboardCheck', 'rose'),
  item('Medicines', '/pharmacist/medicines', 'medicines', 'emerald'),
  item('Bills & Payments', '/pharmacist/bills', 'receipt', 'amber'),
  item('Returns', '/pharmacist/returns', 'rotateCcw', 'cyan'),
  item('Reports', '/pharmacist/reports', 'barChart3', 'purple'),
  item('Notifications', '/pharmacist/notifications', 'notifications', 'rose'),
  item('Settings', '/pharmacist/settings', 'settings', 'teal'),
]
