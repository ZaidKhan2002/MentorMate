const mongoose = require('mongoose');

// Phase 1 messages (userId/text/isMentor, no chatId) may still exist in the
// same collection. Every query filters on chatId, so they are never returned
// or sent to Gemini.
const messageSchema = new mongoose.Schema({
  chatId: { type: mongoose.Schema.Types.ObjectId, ref: 'Chat', required: true },
  role: { type: String, enum: ['user', 'model'], required: true },
  content: { type: String, required: true },
  createdAt: { type: Date, default: Date.now },
});

messageSchema.index({ chatId: 1, createdAt: 1 });

module.exports = mongoose.model('Message', messageSchema);
