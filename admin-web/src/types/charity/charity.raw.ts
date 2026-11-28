export type CharityRole = 'REGULATOR_OFFICER' | 'COMMUNE_OFFICER' | 'COMMUNE_LEADER' | 'DISPATCHER' | 'ACCOUNTANT'

export interface CharityMemberRaw {
  partyId: string
  partyCode: string
  partyKind: 'REGULATOR' | 'ORGANIZATION' | 'COMMUNE'
  partyName: string
  memberId: string
  role: CharityRole
}

export interface PartyRaw {
  partyId: string
  kind: string
  code: string
  name: string
  account: string
  status: string
  registerTransactionHash: string | null
}

export interface HouseholdRaw {
  householdId: string
  householdCode: string
  pk: string
  card: number
  amount: string
  commitment: string
  status: string
  verifiedBy: string
}

export interface HouseholdListRaw {
  listId: string
  status: string
  root: string
  leafCount: number
  submittedBy: string
  reviewedBy: string | null
  transactionHash: string | null
  gasUsed: string | null
}

export interface DonationBatchRaw {
  batchId: string
  reference: string
  amounts: string[]
  total: string
  status: string
  enteredBy: string
  reviewedBy: string | null
  transactionHash: string | null
}

export interface CampaignRaw {
  campaignId: string
  name: string
  epoch: number
  maxPerNullifier: number
  disputeWindowSeconds: number
  disbursement: string
  organizationCode: string
  organizationName: string
  organization: string
}

export interface PayoutRequestRaw {
  requestId: string
  campaignId: string
  nf: string
  amount: string
  epoch: number
  bankAccount: string
  status: string
  createdBy: string
  reviewedBy: string | null
  transactionCode: string | null
  payoutId: number | null
  transactionHash: string | null
  gasUsed: string | null
}

export interface DisputeRaw {
  campaignId: string
  campaignName: string
  organizationCode: string | null
  payoutId: number
  amount: string
  status: string
  transactionCode: string | null
  resolution: string | null
}
