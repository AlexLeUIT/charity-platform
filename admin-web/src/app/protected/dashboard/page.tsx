import CardSection from '@/components/CardSection'
import Loading from '@/components/Loading'
import PageHeader from '@/components/PageHeader'
import { usePermission } from '@/hooks/usePermission'
import { usePools } from '@/hooks/pool'
import { useStudents } from '@/hooks/student'
import { useWalletDeclarations } from '@/hooks/wallet-declaration'
import { useWithdrawals } from '@/hooks/withdrawal'

export default function DashboardPage() {
  const { is } = usePermission()
  const isAffairs = is('STUDENT_AFFAIRS')
  const { students, isLoading, error } = useStudents()
  const { pools } = usePools()
  const { withdrawals } = useWithdrawals('PENDING_APPROVAL')
  const { declarations } = useWalletDeclarations('PENDING', isAffairs)

  return (
    <>
      <PageHeader title="Overview" description="Items waiting for your office" />
      <Loading isLoading={isLoading} error={error} />
      <div className="stat-grid">
        <CardSection title="Students">
          <p className="stat">{students.length}</p>
          <p className="muted">
            {students.filter((s) => s.eligibilityStatus === 'PENDING').length} awaiting eligibility review ·{' '}
            {students.filter((s) => s.eligibilityStatus === 'ELIGIBLE' && s.financeStatus === 'PENDING').length} awaiting funding approval
          </p>
        </CardSection>
        <CardSection title="Deployed pools">
          <p className="stat">{pools.filter((p) => p.isDeployed).length}</p>
          <p className="muted">of {pools.length} pools in total</p>
        </CardSection>
        {isAffairs && (
          <CardSection title="Pending wallet declarations">
            <p className="stat">{declarations.length}</p>
          </CardSection>
        )}
        <CardSection title="Pending withdrawal requests">
          <p className="stat">{withdrawals.length}</p>
        </CardSection>
      </div>
    </>
  )
}
