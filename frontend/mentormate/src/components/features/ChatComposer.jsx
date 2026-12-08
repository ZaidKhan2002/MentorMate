import { useEffect, useRef, useState } from 'react';

const SpeechRecognitionImpl =
  typeof window !== 'undefined' ? window.SpeechRecognition || window.webkitSpeechRecognition : undefined;

// Text input + mic + send. Everything is disabled while a send is in flight.
// onSend(text) resolves to true on success; on failure the text is restored.
const ChatComposer = ({ onSend, disabled }) => {
  const [input, setInput] = useState('');
  const [isRecording, setIsRecording] = useState(false);
  const [micError, setMicError] = useState('');
  const recognitionRef = useRef(null);

  useEffect(() => {
    if (!SpeechRecognitionImpl) return undefined;
    const recognition = new SpeechRecognitionImpl();
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.lang = 'en-US';
    recognition.onresult = (event) => {
      setInput(event.results[0][0].transcript);
      setIsRecording(false);
    };
    recognition.onerror = (event) => {
      setMicError(`Speech recognition error: ${event.error}`);
      setIsRecording(false);
    };
    recognition.onend = () => setIsRecording(false);
    recognitionRef.current = recognition;
    return () => recognition.abort();
  }, []);

  // Stop listening if a send starts.
  useEffect(() => {
    if (disabled && isRecording) {
      recognitionRef.current?.stop();
      setIsRecording(false);
    }
  }, [disabled, isRecording]);

  const toggleMic = () => {
    if (!recognitionRef.current || disabled) return;
    setMicError('');
    if (isRecording) {
      recognitionRef.current.stop();
      setIsRecording(false);
    } else {
      setIsRecording(true);
      recognitionRef.current.start();
    }
  };

  const submit = async (e) => {
    e.preventDefault();
    const text = input.trim();
    if (!text || disabled) return;
    setInput('');
    const ok = await onSend(text);
    if (!ok) setInput(text);
  };

  return (
    <div className="p-4 border-t bg-gray-50">
      {micError && <p className="text-red-500 text-sm pb-2">{micError}</p>}
      <form onSubmit={submit} className="flex gap-3">
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          maxLength={2000}
          placeholder={disabled ? 'Waiting for the mentor…' : 'Type or speak your message...'}
          className="flex-1 p-3 border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 bg-white shadow-sm disabled:bg-gray-100"
          aria-label="Message"
          disabled={disabled}
        />
        <button
          type="button"
          onClick={toggleMic}
          disabled={disabled || !SpeechRecognitionImpl}
          title={SpeechRecognitionImpl ? 'Voice input' : 'Voice input is not supported in this browser'}
          aria-label="Voice input"
          className={`p-3 rounded-lg ${isRecording ? 'bg-red-600' : 'bg-blue-600'} text-white shadow-sm disabled:opacity-40`}
        >
          {isRecording ? 'Stop' : '🎤'}
        </button>
        <button
          type="submit"
          disabled={disabled || !input.trim()}
          className="p-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors shadow-sm disabled:opacity-40"
        >
          Send
        </button>
      </form>
    </div>
  );
};

export default ChatComposer;
