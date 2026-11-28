import mongoose from 'mongoose';

const { Schema } = mongoose;

const CharityPartySchema = new Schema(
  {
    kind: { type: String, enum: ['REGULATOR', 'ORGANIZATION', 'COMMUNE'], required: true },
    code: { type: String, required: true, trim: true, unique: true },
    name: { type: String, required: true, trim: true },
    account: { type: String, required: true, lowercase: true, unique: true },
    status: {
      type: String,
      enum: ['PENDING', 'REGISTERED', 'REJECTED'],
      default: 'PENDING',
      required: true,
    },
    reviewedBy: { type: String, required: false },
    registerTransactionHash: { type: String, required: false },
    registerGasUsed: { type: String, required: false },
  },
  { timestamps: true, versionKey: false },
);

const CharityParty: mongoose.Model<any> =
  mongoose.models.CharityParty || mongoose.model('CharityParty', CharityPartySchema, 'charity_parties');

export { CharityParty };
