const config = require('../config/config');
const Message = require('../models/Message');

// The chat's last HISTORY_LIMIT messages, oldest first.
const loadRecentHistory = async (chatId) => {
  const newestFirst = await Message.find({ chatId })
    .sort({ createdAt: -1, _id: -1 })
    .limit(config.gemini.historyLimit)
    .select('role content')
    .lean();
  return newestFirst.reverse();
};

// Keep whole messages, newest first, while their total length fits in
// maxChars; drop older ones. Then drop leading 'model' turns so the
// conversation sent to Gemini starts with a user turn.
const capHistory = (messages, maxChars) => {
  const kept = [];
  let total = 0;
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const len = messages[i].content.length;
    if (total + len > maxChars) break;
    total += len;
    kept.unshift(messages[i]);
  }
  while (kept.length > 0 && kept[0].role !== 'user') kept.shift();
  return kept;
};

module.exports = { loadRecentHistory, capHistory };
