const axios = require('axios');
const config = require('../config/config');

const SYSTEM_PROMPT = 'You are a mentor for Mentormate, providing concise, helpful advice.';

// Returns the mentor's reply text. Throws if the call fails or yields no text.
const generateMentorReply = async (text) => {
  if (!config.gemini.apiKey) throw new Error('GEMINI_API_KEY is not set');

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(config.gemini.model)}:generateContent`;
  const { data } = await axios.post(
    url,
    {
      contents: [{ role: 'user', parts: [{ text }] }],
      systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
    },
    {
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': config.gemini.apiKey },
      timeout: 60000,
    }
  );

  const parts = data && data.candidates && data.candidates[0] && data.candidates[0].content
    ? data.candidates[0].content.parts || []
    : [];
  const reply = parts
    .filter((p) => typeof p.text === 'string' && !p.thought)
    .map((p) => p.text)
    .join('')
    .trim();
  if (!reply) throw new Error('Gemini returned no text');
  return reply;
};

module.exports = { generateMentorReply };
