const axios = require('axios');
const config = require('../config/config');

// OpenAI TTS (POST /v1/audio/speech). Model: TTS_MODEL (default tts-1).
// NOTE: OpenAI has scheduled tts-1 to shut down on 2027-01-06.
// Returns base64 mp3, or null when TTS is disabled. Throws on failure.
const synthesizeSpeech = async (text) => {
  if (!config.tts.enabled || !config.tts.apiKey) return null;

  const { data } = await axios.post(
    'https://api.openai.com/v1/audio/speech',
    {
      model: config.tts.model,
      voice: config.tts.voice,
      input: text,
      response_format: 'mp3',
    },
    {
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${config.tts.apiKey}` },
      responseType: 'arraybuffer',
      timeout: config.tts.timeoutMs,
    }
  );
  return Buffer.from(data).toString('base64');
};

module.exports = { synthesizeSpeech };
