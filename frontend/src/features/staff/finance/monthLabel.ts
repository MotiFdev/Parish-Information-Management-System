const monthLong = new Intl.DateTimeFormat('en-PH', { month: 'long', year: 'numeric', timeZone: 'UTC' })

/** "2026-07" → "July 2026" */
export const monthLabel = (m: string) => monthLong.format(new Date(`${m}-01T00:00:00Z`))
