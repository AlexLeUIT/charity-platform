import type { StudentOverviewEntity, StudentOverviewRaw } from '@/types/student'

export function adaptStudentOverview(raw: StudentOverviewRaw): StudentOverviewEntity {
  return {
    ...raw,
    declarablePools: raw.pools.filter(
      (pool) =>
        !raw.scholarships.some((s) => s.poolId === pool.poolId) &&
        !raw.walletDeclarations.some((d) => d.poolId === pool.poolId && d.status !== 'REJECTED'),
    ),
    programNames: Object.fromEntries(raw.pools.map((pool) => [pool.poolId, pool.programName])),
    hasScholarshipReady: raw.scholarships.some((s) => s.status === 'ROOT_APPROVED'),
  }
}
