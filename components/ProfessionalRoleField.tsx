import { rolesForPortal } from '@/lib/reportRules'

type Props = { portal: string; value: string; onChange: (role: string) => void; signIn?: boolean }

export default function ProfessionalRoleField({ portal, value, onChange, signIn }: Props) {
  const choices = rolesForPortal(portal)
  if (!choices.length) return null
  return (
    <div>
      <label htmlFor="professional-role" className="mb-2 block text-sm font-semibold text-[#006795]">Professional role</label>
      <select id="professional-role" required value={value} onChange={event => onChange(event.target.value)}
        className="w-full rounded-lg border border-gray-300 bg-white px-4 py-3 text-gray-900">
        <option value="">Select your role</option>
        {choices.map(role => <option key={role} value={role}>{signIn && portal === 'inspector' ? 'Sign In as ' : ''}{role}</option>)}
      </select>
    </div>
  )
}
