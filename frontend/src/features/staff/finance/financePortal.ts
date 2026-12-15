import { PriestLayout } from '../../../layouts/PriestLayout'
import { StaffLayout } from '../../../layouts/StaffLayout'
import type { FinancePortal } from './financeApi'

/**
 * The Financial Management pages in each portal. The parish office keeps the
 * records; the priest monitors them read-only, and can verify collections.
 */
export const financePortals = {
  secretary: {
    layout: StaffLayout,
    readOnly: false,
    paths: {
      dashboard: '/secretary/finance',
      collections: '/secretary/offerings',
      allocation: '/secretary/fund-allocation',
      disbursements: '/secretary/disbursements',
      reports: '/secretary/financial-reports',
    },
    /** Where the percentages are changed; the priest only reads them. */
    settings: '/secretary/settings#funds' as string | undefined,
  },
  priest: {
    layout: PriestLayout,
    readOnly: true,
    paths: {
      dashboard: '/priest/finance',
      collections: '/priest/collections',
      allocation: '/priest/fund-allocation',
      disbursements: '/priest/disbursements',
      reports: '/priest/financial-reports',
    },
    settings: undefined as string | undefined,
  },
} satisfies Record<FinancePortal, unknown>
