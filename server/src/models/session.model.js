import mongoose from 'mongoose';

const sessionSchema = new mongoose.Schema(
  {
    _id: { type: String, required: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    // Null permits pre-rotation JWTs until their existing eight-hour expiry.
    tokenVersion: { type: String, default: null },
    expiresAt: { type: Date, required: true, expires: 0 },
  },
  { versionKey: false },
);

export const Session = mongoose.model('Session', sessionSchema);
