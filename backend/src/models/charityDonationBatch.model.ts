import mongoose from 'mongoose';

const { Schema } = mongoose;

const CharityDonationBatchSchema = new Schema(
  {
    organization: { type: Schema.Types.ObjectId, ref: 'CharityParty', required: true },
    reference: { type: String, required: true, trim: true },
    amounts: [{ type: String, required: true }],
    total: { type: String, required: true },
    batchRoot: { type: String, required: true, lowercase: true, unique: true },
    status: {
      type: String,
      enum: ['PENDING', 'RECORDED', 'REJECTED'],
      default: 'PENDING',
      required: true,
    },
    enteredBy: { type: String, required: true },
    reviewedBy: { type: String, required: false },
    batchId: { type: Number, required: false },
    transactionHash: { type: String, required: false },
    gasUsed: { type: String, required: false },
  },
  { timestamps: true, versionKey: false },
);

const CharityDonationBatch: mongoose.Model<any> =
  mongoose.models.CharityDonationBatch ||
  mongoose.model('CharityDonationBatch', CharityDonationBatchSchema, 'charity_donation_batches');

export { CharityDonationBatch };
