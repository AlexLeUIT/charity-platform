import mongoose from 'mongoose';

const { Schema } = mongoose;

const CharityCampaignSchema = new Schema(
  {
    organization: { type: Schema.Types.ObjectId, ref: 'CharityParty', required: true },
    name: { type: String, required: true, trim: true },
    epoch: { type: Number, required: true },
    maxPerNullifier: { type: Number, required: true },
    disputeWindowSeconds: { type: Number, required: true },
    disbursement: { type: String, required: true, lowercase: true, unique: true },
    createdBy: { type: String, required: true },
    transactionHash: { type: String, required: true },
    gasUsed: { type: String, required: true },
  },
  { timestamps: true, versionKey: false },
);

const CharityCampaign: mongoose.Model<any> =
  mongoose.models.CharityCampaign || mongoose.model('CharityCampaign', CharityCampaignSchema, 'charity_campaigns');

export { CharityCampaign };
