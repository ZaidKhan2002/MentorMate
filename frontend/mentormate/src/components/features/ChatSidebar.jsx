const formatWhen = (iso) => {
  const d = new Date(iso);
  const sameDay = d.toDateString() === new Date().toDateString();
  return sameDay
    ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleDateString([], { month: 'short', day: 'numeric' });
};

const ChatSidebar = ({ chats, status, error, activeChatId, onNewChat, onOpen, onDelete, onRetry, disabled }) => {
  return (
    <aside className="w-full md:w-72 shrink-0 bg-white md:border-r flex flex-col md:h-full">
      <div className="p-4 border-b">
        <button
          type="button"
          onClick={onNewChat}
          className="w-full p-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
        >
          + New chat
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto p-2" aria-label="Recent chats">
        {status === 'loading' && <p className="p-3 text-sm text-gray-500">Loading chats…</p>}
        {status === 'error' && (
          <div className="p-3 text-sm text-red-600">
            {error}{' '}
            <button type="button" onClick={onRetry} className="underline">
              Retry
            </button>
          </div>
        )}
        {status === 'ready' && chats.length === 0 && (
          <p className="p-3 text-sm text-gray-500">No chats yet. Send a message to start one.</p>
        )}
        <ul className="space-y-1">
          {chats.map((chat) => {
            const active = chat._id === activeChatId;
            return (
              <li
                key={chat._id}
                className={`group flex items-center rounded-lg ${active ? 'bg-blue-100' : 'hover:bg-gray-100'}`}
              >
                <button
                  type="button"
                  onClick={() => onOpen(chat._id)}
                  aria-current={active ? 'page' : undefined}
                  className="flex-1 min-w-0 text-left px-3 py-2"
                >
                  <span className={`block truncate text-sm ${active ? 'font-semibold text-blue-900' : 'text-gray-800'}`}>
                    {chat.title}
                  </span>
                  <span className="block text-xs text-gray-500">{formatWhen(chat.updatedAt)}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onDelete(chat)}
                  disabled={disabled}
                  aria-label={`Delete chat ${chat.title}`}
                  title="Delete chat"
                  className="px-3 py-2 text-gray-400 hover:text-red-600 disabled:opacity-40"
                >
                  ✕
                </button>
              </li>
            );
          })}
        </ul>
      </nav>
    </aside>
  );
};

export default ChatSidebar;
