import Badge from '@/components/Badge'
import Button from '@/components/Button'
import CardSection from '@/components/CardSection'
import Loading from '@/components/Loading'
import Notice from '@/components/Notice'
import PageHeader from '@/components/PageHeader'
import { useStudentOverview } from '@/hooks/student'
import { useWithdrawal } from '@/hooks/withdrawal'
import { useSecretsStore } from '@/store/secretsSlice'
import { formatEth, shortHex } from '@/utils/format'
import ProgressLog from './component/ProgressLog'
import UnlockBackup from './component/UnlockBackup'

export default function WithdrawalPage() {
  const { overview, isLoading, error } = useStudentOverview()
  const secrets = useSecretsStore((state) => state.secrets)
  const forget = useSecretsStore((state) => state.forget)
  const { log, result, busy, message, withdraw } = useWithdrawal()

  if (!overview) return <Loading isLoading={isLoading} error={error} />

  const scholarship = secrets ? overview.scholarships.find((s) => s.poolId === secrets.poolId) : undefined
  const programName = secrets ? overview.programNames[secrets.poolId] ?? shortHex(secrets.poolId) : ''

  return (
    <>
      <PageHeader
        title="Withdraw scholarship"
        description="The note is decrypted and the proof is generated right on your device. The university receives only the proof and the four public values."
      />
      <Notice message={message} />

      {!secrets && <UnlockBackup studentId={overview.studentId} />}

      {secrets && (
        <CardSection title={`Scholarship: ${programName}`}>
          <p>
            Recipient wallet <code>{secrets.walletAddress}</code> · amount {formatEth(overview.amountWei)} ·{' '}
            {scholarship ? <Badge status={scholarship.status} /> : <span className="muted">no scholarship for this declaration yet</span>}
          </p>
          <div className="row-actions">
            <Button onClick={() => withdraw(secrets)} disabled={busy || scholarship?.status !== 'ROOT_APPROVED'}>
              {busy ? 'Working…' : 'Generate proof and submit'}
            </Button>
            <Button variant="secondary" onClick={forget} disabled={busy}>Lock (remove keys from the page)</Button>
          </div>
          {scholarship && scholarship.status !== 'ROOT_APPROVED' && (
            <p className="muted">You can withdraw once the status is “Ready to withdraw” (the university has issued the scholarship and approved the root).</p>
          )}
        </CardSection>
      )}

      <ProgressLog log={log} result={result} />
    </>
  )
}
