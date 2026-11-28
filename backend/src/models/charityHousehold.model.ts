import mongoose from 'mongoose';

const { Schema } = mongoose;

const CharityHouseholdSchema = new Schema(
  {
    commune: { type: Schema.Types.ObjectId, ref: 'CharityParty', required: true },
    householdCode: { type: String, required: true, trim: true },
    pk: { type: String, required: true, lowercase: true },
    card: { type: Number, required: true, default: 1 },
    amount: { type: String, required: true },
    commitment: { type: String, required: true, lowercase: true },
    verifiedBy: { type: String, required: true },
    status: { type: String, enum: ['VERIFIED', 'LISTED'], default: 'VERIFIED', required: true },
  },
  { timestamps: true, versionKey: false },
);

CharityHouseholdSchema.index({ commune: 1, householdCode: 1 }, { unique: true });
CharityHouseholdSchema.index({ commitment: 1 }, { unique: true });

const CharityHousehold: mongoose.Model<any> =
  mongoose.models.CharityHousehold || mongoose.model('CharityHousehold', CharityHouseholdSchema, 'charity_households');

export { CharityHousehold };
