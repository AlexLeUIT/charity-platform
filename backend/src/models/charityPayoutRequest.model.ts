import mongoose from 'mongoose';

const { Schema } = mongoose;

const CharityPayoutRequestSchema = new Schema(
  {
    campaign: { type: Schema.Types.ObjectId, ref: 'CharityCampaign', required: true },
    organization: { type: Schema.Types.ObjectId, ref: 'CharityParty', required: true },
    root: { type: String, required: true, lowercase: true },
    nf: { type: String, required: true, lowercase: true },
    amount: { type: String, required: true },
    epoch: { type: Number, required: true },
    calldata: { type: String, required: true, lowercase: true },
    proofHash: { type: String, required: true, lowercase: true, unique: true },
    bankAccount: { type: String, required: true, trim: true },
    status: {
      type: String,
      enum: ['PENDING', 'APPROVED', 'REJECTED', 'RECORDED'],
      default: 'PENDING',
      required: true,
    },
    createdBy: { type: String, required: true },
    reviewedBy: { type: String, required: false },
    recordedBy: { type: String, required: false },
    transactionCode: { type: String, required: false },
    transferFingerprint: { type: String, required: false, lowercase: true },
    payoutId: { type: Number, required: false },
    transactionHash: { type: String, required: false },
    gasUsed: { type: String, required: false },
    resolution: {
      evidence: { type: String, required: false },
      evidenceHash: { type: String, required: false },
      resolvedBy: { type: String, required: false },
      transactionHash: { type: String, required: false },
    },
  },
  { timestamps: true, versionKey: false },
);

const CharityPayoutRequest: mongoose.Model<any> =
  mongoose.models.CharityPayoutRequest ||
  mongoose.model('CharityPayoutRequest', CharityPayoutRequestSchema, 'charity_payout_requests');

export { CharityPayoutRequest };
