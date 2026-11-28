export interface CampaignRaw {
  campaignId: string
  name: string
  epoch: number
  organizationCode: string
  organizationName: string
  organization: string
  disputeWindowSeconds: number
}

export interface PublishedListRaw {
  communeCode: string
  communeName: string
  root: string
  commitments: string[]
  isCurrent: boolean
}

export interface PayoutRaw {
  payoutId: number
  nf: string
  root: string
  epoch: number
  amount: string
  method: string
  status: string
  answerDeadline: number
  confirmTag: string
  disputeTag: string
  unanswered: boolean
}

export interface RelayResultRaw {
  payoutId: number
  answer: string
  status: string
  transactionHash: string
}
