const mongoose = require('mongoose');

const chatSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    title: { type: String, default: 'New chat', maxlength: 40 },
  },
  { timestamps: true }
);

// "My chats, newest activity first". The userId prefix also serves
// plain userId lookups, so no separate userId index is needed.
chatSchema.index({ userId: 1, updatedAt: -1 });

module.exports = mongoose.model('Chat', chatSchema);
