import CardSection from '@/components/CardSection'
import type { ProveResult } from '@/workers/proverClient'

export default function ProgressLog({ log, result }: { log: string[]; result: ProveResult | null }) {
  if (log.length === 0) return null

  return (
    <CardSection title="Progress">
      <ol className="log">
        {log.map((line, index) => (
          <li key={index}>{line}</li>
        ))}
      </ol>
      {result && (
        <p className="muted">
          Tree + witness {Math.round(result.tree_and_witness_ms)} ms · keygen {Math.round(result.setup_ms)} ms · prove{' '}
          {Math.round(result.prove_ms)} ms (a single run in this browser — not an experimental measurement).
        </p>
      )}
    </CardSection>
  )
}
