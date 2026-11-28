import mongoose from 'mongoose';
const { Schema } = mongoose;

const WalletDeclarationSchema = new Schema(
  {
    university: { type: Schema.Types.ObjectId, ref: 'CharityUniversity', required: true },
    universityStudent: { type: Schema.Types.ObjectId, ref: 'CharityUniversityStudent', required: true },
    pool: { type: Schema.Types.ObjectId, ref: 'CharityScholarshipPool', required: true },
    walletAddress: { type: String, required: true, lowercase: true, match: /^0x[0-9a-f]{40}$/ },
    publicKey: { type: String, required: true, match: /^0x04[0-9a-fA-F]{128}$/ },
    spendingPublicKey: { type: String, required: true, lowercase: true, match: /^0x[0-9a-f]{64}$/ },
    chainId: { type: String, required: true },
    poolAddress: { type: String, required: true, lowercase: true },
    nonce: { type: String, required: true },
    message: { type: String, required: true },
    signature: { type: String, required: true },
    status: { type: String, enum: ['PENDING', 'APPROVED', 'REJECTED'], default: 'PENDING', required: true },
    reviewedBy: String,
    reviewedAt: Date,
    rejectReason: String,
  },
  { timestamps: true, versionKey: false },
);

WalletDeclarationSchema.index(
  { pool: 1, universityStudent: 1 },
  { unique: true, partialFilterExpression: { status: 'PENDING' } },
);

const WalletDeclaration: mongoose.Model<any> =
  mongoose.models.CharityWalletDeclaration ||
  mongoose.model('CharityWalletDeclaration', WalletDeclarationSchema, 'charity_wallet_declarations');
export { WalletDeclaration };
