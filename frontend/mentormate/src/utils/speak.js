// Fallback voice: read text aloud with the browser's built-in speech synthesis.
// Used when the server sends no TTS audio (TTS disabled or failed) or when
// playing the audio fails. Returns false if the browser has no speechSynthesis.
export const speak = (text) => {
  if (!text || typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return false;
  }
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = 'en-US';
  window.speechSynthesis.speak(utterance);
  return true;
};
