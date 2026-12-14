import { useState, type FormEvent } from 'react'
import { Field } from '../../../components/ui/Field'
import { Icon } from '../../../components/ui/Icon'
import { btnPrimary, btnSecondary, inputClass } from '../../../components/ui/styles'
import { Group, PersonPicker } from './ParishionerForm'
import type { DirectorySona, Household, Parishioner } from './parishionerData'

export type HouseholdInput = Omit<Household, 'id' | 'number'>

const blank: HouseholdInput = {
  headId: null,
  street: '',
  barangay: '',
  city: '',
  sonaId: '',
  chapelId: '',
}

type Key = keyof HouseholdInput
type Errors = Partial<Record<Key, string>>

interface Props {
  household?: Household
  people: Parishioner[]
  sonas: DirectorySona[]
  onSave: (input: HouseholdInput) => Promise<Errors | void>
  onCancel: () => void
}

// Register and Edit share this form. The number is given by the system; members join from their own record.
export function HouseholdForm({ household, people, sonas, onSave, onCancel }: Props) {
  const [form, setForm] = useState<HouseholdInput>(household ? { ...household } : blank)
  const [errors, setErrors] = useState<Errors>({})
  const [saving, setSaving] = useState(false)
  const sona = sonas.find((s) => s.id === form.sonaId)

  const set = <K extends Key>(k: K, v: HouseholdInput[K]) => {
    setForm((f) => ({ ...f, [k]: v }))
    setErrors((e) => ({ ...e, [k]: undefined }))
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (saving) return
    const need = (k: Key, msg: string) => (String(form[k] ?? '').trim() ? undefined : msg)
    const next: Errors = {
      street: need('street', 'Enter the street or purok.'),
      barangay: need('barangay', 'Enter the barangay.'),
      city: need('city', 'Enter the city or municipality.'),
      sonaId: need('sonaId', 'Choose the Sona.'),
      chapelId: need('chapelId', 'Choose the chapel.'),
    }
    setErrors(next)
    const first = (Object.keys(next) as Key[]).find((k) => next[k])
    if (first) return document.getElementById(`hf-${first}`)?.focus()
    setSaving(true)
    const refused = await onSave(form).finally(() => setSaving(false))
    if (refused) {
      setErrors(refused)
      const bad = (Object.keys(refused) as Key[]).find((k) => refused[k])
      if (bad) document.getElementById(`hf-${bad}`)?.focus()
    }
  }

  const text = (k: 'street' | 'barangay' | 'city', label: string, opts: { autoComplete?: string; className?: string } = {}) => (
    <Field label={label} htmlFor={`hf-${k}`} required error={errors[k]} className={opts.className}>
      <input
        id={`hf-${k}`}
        type="text"
        autoComplete={opts.autoComplete ?? 'off'}
        value={form[k]}
        onChange={(e) => set(k, e.target.value)}
        aria-invalid={errors[k] ? true : undefined}
        aria-describedby={errors[k] ? `hf-${k}-error` : undefined}
        className={inputClass}
      />
    </Field>
  )

  return (
    <form noValidate onSubmit={submit} aria-labelledby="hf-title" className="flex h-full flex-col bg-white">
      <header className="flex items-start gap-3 border-b border-stone-200 px-5 pt-5 pb-4">
        <div className="min-w-0 flex-1">
          <h2 id="hf-title" className="font-serif text-3xl font-semibold text-stone-900">
            {household ? `Edit household ${household.number}` : 'Register household'}
          </h2>
          <p className="text-sm text-stone-600">
            {household ? 'Fields marked * are required.' : 'The household number is given when you save. Fields marked * are required.'}
          </p>
        </div>
        <button
          type="button"
          onClick={onCancel}
          aria-label="Close form"
          className="-mt-1 -mr-2 grid size-11 shrink-0 place-items-center rounded-lg text-stone-500 hover:bg-stone-100 hover:text-stone-800"
        >
          <Icon name="close" />
        </button>
      </header>

      <div className="relative min-h-0 flex-1 overflow-y-auto">
        <Group title="Household head">
          <div className="sm:col-span-2">
            <PersonPicker
              id="hf-headId"
              label="Head"
              value={form.headId}
              options={people.filter((p) => !p.archived)}
              onChange={(v) => set('headId', v)}
              error={errors.headId}
              hint="Optional. The head joins this household; if they headed another one, that one is left without a head."
              empty="No one by that name. Add them in Parishioners first."
            />
          </div>
        </Group>

        <Group title="Address">
          {text('street', 'Street or purok', {
            autoComplete: 'address-line1',
            className: 'sm:col-span-2',
          })}
          {text('barangay', 'Barangay')}
          {text('city', 'City or municipality', {
            autoComplete: 'address-level2',
          })}
          <Field label="Sona" htmlFor="hf-sonaId" required error={errors.sonaId}>
            <select
              id="hf-sonaId"
              value={form.sonaId}
              onChange={(e) => {
                set('sonaId', e.target.value)
                set('chapelId', sonas.find((s) => s.id === e.target.value)?.chapels.filter((c) => c.active)[0]?.id ?? '')
              }}
              aria-invalid={errors.sonaId ? true : undefined}
              className={inputClass}
            >
              <option value="">Choose a Sona</option>
              {sonas.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Chapel (GKK)" htmlFor="hf-chapelId" required error={errors.chapelId} hint={sona ? undefined : 'Choose the Sona first.'}>
            <select
              id="hf-chapelId"
              value={form.chapelId}
              onChange={(e) => set('chapelId', e.target.value)}
              disabled={!sona}
              aria-invalid={errors.chapelId ? true : undefined}
              className={`${inputClass} disabled:bg-stone-50`}
            >
              <option value="">{sona ? 'Choose a chapel' : 'Choose the Sona first'}</option>
              {sona?.chapels
                .filter((c) => c.active || c.id === household?.chapelId)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                    {c.active ? '' : ' (inactive)'}
                  </option>
                ))}
            </select>
          </Field>
        </Group>
      </div>

      <div className="flex flex-col-reverse gap-2 border-t border-stone-200 bg-ivory px-5 py-4 sm:flex-row sm:justify-end [&>button]:whitespace-nowrap">
        <button type="button" onClick={onCancel} className={btnSecondary}>
          Cancel
        </button>
        <button type="submit" disabled={saving} className={`${btnPrimary} disabled:cursor-wait disabled:opacity-70`}>
          {saving ? 'Saving…' : household ? 'Save changes' : 'Register household'}
        </button>
      </div>
    </form>
  )
}
