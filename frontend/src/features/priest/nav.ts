import type { PortalNavGroup } from '../../layouts/portalTypes'

// Routes and labels from section 4.2 of the specification.
export const priestNav: PortalNavGroup[] = [
  {
    items: [
      {
        label: 'Dashboard & Analytics',
        href: '/priest/dashboard',
        icon: 'gauge',
      },
      {
        label: 'Certificate Approvals',
        href: '/priest/records/verify',
        icon: 'seal',
      },
      {
        label: 'Sacramental Review',
        href: '/priest/records/sacramental',
        icon: 'book',
      },
      { label: 'Event Approvals', href: '/priest/events', icon: 'calendar' },
      { label: 'Reports & Analytics', href: '/priest/reports', icon: 'chart' },
      { label: 'AI Record Search', href: '/priest/ai-search', icon: 'search' },
    ],
  },
  {
    heading: 'Financial Management',
    items: [
      { label: 'Financial Overview', href: '/priest/finance', icon: 'gauge' },
      { label: 'Collection Records', href: '/priest/collections', icon: 'wallet' },
      { label: 'Fund Allocation', href: '/priest/fund-allocation', icon: 'sliders' },
      { label: 'Disbursements', href: '/priest/disbursements', icon: 'upload' },
      { label: 'Financial Reports', href: '/priest/financial-reports', icon: 'chart' },
    ],
  },
  {
    heading: 'Account',
    items: [{ label: 'Profile Settings', href: '/priest/profile', icon: 'user' }],
  },
]

export const priestNavItems = priestNav.flatMap((g) => g.items)
