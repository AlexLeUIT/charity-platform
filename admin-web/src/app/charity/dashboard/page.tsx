import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Button from '@/components/Button'
import Loading from '@/components/Loading'
import { charityApi } from '@/api/charity/charity.api'
import type { CharityMemberRaw } from '@/types/charity/charity.raw'
import CommunePanel from './component/CommunePanel'
import OrganizationPanel from './component/OrganizationPanel'
import RegulatorPanel from './component/RegulatorPanel'

const ROLE_LABEL: Record<string, string> = {
  REGULATOR_OFFICER: 'Regulator officer',
  COMMUNE_OFFICER: 'Commune officer',
  COMMUNE_LEADER: 'Commune leader',
  DISPATCHER: 'Dispatcher',
  ACCOUNTANT: 'Accountant',
}

export default function CharityDashboardPage() {
  const navigate = useNavigate()
  const [member, setMember] = useState<CharityMemberRaw | null>(null)

  useEffect(() => {
    charityApi
      .me()
      .then(setMember)
      .catch(() => navigate('/charity/login', { replace: true }))
  }, [navigate])

  async function logout() {
    await charityApi.logout()
    navigate('/charity/login')
  }

  if (!member) return <Loading isLoading error={null} />

  return (
    <main style={{ display: 'grid', gap: 16, padding: 24 }}>
      <header className="page-header">
        <div>
          <h1>{member.partyName}</h1>
          <p className="muted" data-testid="charity-member">
            {member.partyCode} · {member.memberId} · {ROLE_LABEL[member.role]}
          </p>
        </div>
        <Button variant="secondary" onClick={logout}>
          Sign out
        </Button>
      </header>
      {member.partyKind === 'REGULATOR' && <RegulatorPanel />}
      {member.partyKind === 'COMMUNE' && <CommunePanel role={member.role} />}
      {member.partyKind === 'ORGANIZATION' && <OrganizationPanel role={member.role} />}
    </main>
  )
}
