import mongoose from 'mongoose';

const { Schema } = mongoose;

const CharityMemberSchema = new Schema(
  {
    party: { type: Schema.Types.ObjectId, ref: 'CharityParty', required: true },
    memberId: { type: String, required: true, trim: true },
    role: {
      type: String,
      enum: ['REGULATOR_OFFICER', 'COMMUNE_OFFICER', 'COMMUNE_LEADER', 'DISPATCHER', 'ACCOUNTANT'],
      required: true,
    },
    passwordHash: { type: String, required: false },
    status: { type: String, enum: ['ACTIVE', 'INACTIVE'], default: 'ACTIVE', required: true },
  },
  { timestamps: true, versionKey: false },
);

CharityMemberSchema.index({ party: 1, memberId: 1 }, { unique: true });

const CharityMember: mongoose.Model<any> =
  mongoose.models.CharityMember || mongoose.model('CharityMember', CharityMemberSchema, 'charity_members');

export { CharityMember };
