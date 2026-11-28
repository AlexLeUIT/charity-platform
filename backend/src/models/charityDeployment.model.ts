import mongoose from 'mongoose';

const { Schema } = mongoose;

const CharityDeploymentSchema = new Schema(
  {
    chainId: { type: String, required: true },
    admin: { type: String, required: true, lowercase: true },
    relayer: { type: String, required: true, lowercase: true },
    registry: { type: String, required: true, lowercase: true },
    householdRoots: { type: String, required: true, lowercase: true },
    donationLedger: { type: String, required: true, lowercase: true },
    disbursementVerifier: { type: String, required: true, lowercase: true },
    poseidon: { type: String, required: true, lowercase: true },
    gasUsed: { type: Schema.Types.Mixed, required: true },
  },
  { timestamps: true, versionKey: false },
);

const CharityDeployment: mongoose.Model<any> =
  mongoose.models.CharityDeployment ||
  mongoose.model('CharityDeployment', CharityDeploymentSchema, 'charity_deployments');

export { CharityDeployment };
