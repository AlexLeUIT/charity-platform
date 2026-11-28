import mongoose from 'mongoose';

const { Schema } = mongoose;

const CharityHouseholdListSchema = new Schema(
  {
    commune: { type: Schema.Types.ObjectId, ref: 'CharityParty', required: true },
    households: [{ type: Schema.Types.ObjectId, ref: 'CharityHousehold' }],
    commitments: [{ type: String, lowercase: true }],
    root: { type: String, required: true, lowercase: true },
    status: {
      type: String,
      enum: ['SUBMITTED', 'PUBLISHED', 'REJECTED'],
      default: 'SUBMITTED',
      required: true,
    },
    submittedBy: { type: String, required: true },
    reviewedBy: { type: String, required: false },
    transactionHash: { type: String, required: false },
    gasUsed: { type: String, required: false },
    publishedAt: { type: Date, required: false },
  },
  { timestamps: true, versionKey: false },
);

const CharityHouseholdList: mongoose.Model<any> =
  mongoose.models.CharityHouseholdList ||
  mongoose.model('CharityHouseholdList', CharityHouseholdListSchema, 'charity_household_lists');

export { CharityHouseholdList };
