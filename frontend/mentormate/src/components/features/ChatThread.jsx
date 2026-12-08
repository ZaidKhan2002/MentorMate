import { useEffect, useRef } from 'react';
import ChatComposer from './ChatComposer';

// One interleaved conversation: user on the right, mentor on the left.
// Only a reply received in this session has audio; history never does.
const ChatThread = ({ title, messages, status, error, onRetry, sending, sendError, onSend }) => {
  const endRef = useRef(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  return (
    <section className="flex-1 min-w-0 flex flex-col bg-white md:h-full">
      <h2 className="text-lg font-semibold text-gray-700 px-6 py-3 border-b truncate">{title}</h2>

      <div className="flex-1 overflow-y-auto p-6 space-y-4">
        {status === 'loading' && <p className="text-gray-500">Loading chat…</p>}
        {status === 'error' && (
          <p className="text-red-600">
            {error}{' '}
            {onRetry && (
              <button type="button" onClick={onRetry} className="underline">
                Retry
              </button>
            )}
          </p>
        )}
        {status !== 'loading' && status !== 'error' && messages.length === 0 && !sending && (
          <p className="text-gray-500">Ask your mentor anything to start a new chat.</p>
        )}

        {messages.map((msg) => {
          const isModel = msg.role === 'model';
          return (
            <div key={msg._id} className={`flex ${isModel ? 'justify-start' : 'justify-end'}`}>
              <div
                className={`p-4 rounded-xl max-w-[85%] ${
                  isModel ? 'bg-blue-100 border-l-4 border-blue-600' : 'bg-green-100 border-r-4 border-green-600'
                } ${msg.pending ? 'opacity-60' : ''}`}
              >
                <p className="text-gray-800 whitespace-pre-wrap">{msg.content}</p>
                <span className="text-xs text-gray-500 mt-2 block">
                  {new Date(msg.createdAt).toLocaleTimeString()}
                </span>
                {isModel && msg.audio && (
                  // No autoPlay: a new reply is played once by ChatPage; controls allow replay.
                  <audio controls src={msg.audio} className="mt-3 w-full h-9" />
                )}
              </div>
            </div>
          );
        })}

        {sending && (
          <div className="flex justify-start" aria-label="Mentor is typing">
            <div className="p-4 rounded-xl bg-blue-100 border-l-4 border-blue-600 flex space-x-2">
              <div className="w-3 h-3 bg-blue-600 rounded-full animate-bounce" />
              <div className="w-3 h-3 bg-blue-600 rounded-full animate-bounce [animation-delay:100ms]" />
              <div className="w-3 h-3 bg-blue-600 rounded-full animate-bounce [animation-delay:200ms]" />
            </div>
          </div>
        )}
        <div ref={endRef} />
      </div>

      {sendError && <p className="text-red-500 text-sm text-center py-2">{sendError}</p>}
      <ChatComposer onSend={onSend} disabled={sending || status === 'loading'} />
    </section>
  );
};

export default ChatThread;
