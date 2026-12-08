const Chat = require('../models/Chat');
const Message = require('../models/Message');
const { generateMentorReply } = require('../services/gemini');
const { loadRecentHistory } = require('../services/history');
const { synthesizeSpeech } = require('../services/tts');
const logError = require('../utils/logError');

const CHAT_FIELDS = '_id title createdAt updatedAt';
const MESSAGE_FIELDS = '_id role content createdAt';
const TITLE_MAX = 40;

const notFound = (res) => res.status(404).json({ error: 'Chat not found' });

// Owner check: another user's chat is indistinguishable from a missing one.
const findOwnedChat = (id, userId) => Chat.findOne({ _id: id, userId }).select(CHAT_FIELDS);

// First 40 UTF-16 units of the message, whitespace collapsed, never splitting
// a surrogate pair (so it always fits the schema's maxlength).
const makeTitle = (content) => {
  let title = '';
  for (const ch of content.replace(/\s+/g, ' ').trim()) {
    if (title.length + ch.length > TITLE_MAX) break;
    title += ch;
  }
  return title || 'New chat';
};

const messageDto = (m) => ({ _id: m._id, role: m.role, content: m.content, createdAt: m.createdAt });

exports.createChat = async (req, res) => {
  const chat = await Chat.create({ userId: req.user.id });
  const { _id, title, createdAt, updatedAt } = chat;
  res.status(201).json({ chat: { _id, title, createdAt, updatedAt } });
};

exports.listChats = async (req, res) => {
  const chats = await Chat.find({ userId: req.user.id })
    .sort({ updatedAt: -1, _id: -1 })
    .limit(20)
    .select(CHAT_FIELDS);
  res.json({ chats });
};

exports.getChat = async (req, res) => {
  const chat = await findOwnedChat(req.params.id, req.user.id);
  if (!chat) return notFound(res);
  const messages = await Message.find({ chatId: chat._id }).sort({ createdAt: 1, _id: 1 }).select(MESSAGE_FIELDS);
  return res.json({ chat, messages });
};

exports.sendMessage = async (req, res) => {
  const receivedAt = new Date();
  const { content } = req.body;

  const chat = await findOwnedChat(req.params.id, req.user.id);
  if (!chat) return notFound(res);
  const history = await loadRecentHistory(chat._id);
  const isFirstMessage = history.length === 0;

  // 1. Ask Gemini first, with the recent conversation as context. On failure
  //    (after retries; the service logs each attempt) nothing is saved.
  let reply;
  try {
    reply = await generateMentorReply(history, content);
  } catch {
    return res.status(502).json({ error: 'The mentor is unavailable right now. Please try again.' });
  }

  // 2. Save both messages, then bump the chat (and title it on first message).
  const [userMessage, modelMessage] = await Message.insertMany([
    { chatId: chat._id, role: 'user', content, createdAt: receivedAt },
    { chatId: chat._id, role: 'model', content: reply },
  ]);
  const set = { updatedAt: new Date() };
  if (isFirstMessage) set.title = makeTitle(content);
  const updated = await Chat.findOneAndUpdate(
    { _id: chat._id, userId: req.user.id },
    { $set: set },
    { new: true, timestamps: false }
  ).select(CHAT_FIELDS);
  if (!updated) {
    // The chat was deleted while Gemini was answering: don't leave orphans.
    await Message.deleteMany({ _id: { $in: [userMessage._id, modelMessage._id] } });
    return notFound(res);
  }

  // 3. Voice is optional: on TTS failure, audio is null and the client
  //    speaks the reply with the browser's speechSynthesis.
  let audio = null;
  try {
    audio = await synthesizeSpeech(reply);
  } catch (err) {
    logError('tts', err);
  }

  return res.json({ chat: updated, userMessage: messageDto(userMessage), modelMessage: messageDto(modelMessage), audio });
};

exports.deleteChat = async (req, res) => {
  const chat = await findOwnedChat(req.params.id, req.user.id);
  if (!chat) return notFound(res);
  await Message.deleteMany({ chatId: chat._id });
  await Chat.deleteOne({ _id: chat._id, userId: req.user.id });
  return res.status(204).end();
};
