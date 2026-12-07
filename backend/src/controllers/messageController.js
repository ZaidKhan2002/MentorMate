const Message = require('../models/Message');
const { generateMentorReply } = require('../services/gemini');
const { synthesizeSpeech } = require('../services/tts');
const logError = require('../utils/logError');

exports.sendMessage = async (req, res) => {
  const { text } = req.body;
  const userId = req.user.id;
  const receivedAt = new Date();

  // 1. Ask Gemini first. On failure nothing is saved.
  let mentorText;
  try {
    mentorText = await generateMentorReply(text);
  } catch (err) {
    logError('gemini', err);
    return res.status(502).json({ error: 'The mentor is unavailable right now. Please try again.' });
  }

  // 2. Save the user message and the reply together.
  const [userMessage, mentorMessage] = await Message.insertMany([
    { userId, text, createdAt: receivedAt },
    { userId, text: mentorText, isMentor: true },
  ]);

  // 3. Voice is optional: on TTS failure, send the text with audio: null and
  //    the client speaks it with the browser's speechSynthesis.
  let audio = null;
  try {
    audio = await synthesizeSpeech(mentorText);
  } catch (err) {
    logError('tts', err);
  }

  return res.json({ userMessage, mentorMessage, audio });
};

exports.getMessages = async (req, res) => {
  const messages = await Message.find({ userId: req.user.id }).sort({ createdAt: 1, _id: 1 });
  res.json(messages);
};
