import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../context/auth-context';
import Header from '../components/common/Header';
import ChatSidebar from '../components/features/ChatSidebar';
import ChatThread from '../components/features/ChatThread';
import { createChat, deleteChat, errorMessage, getChat, isTimeout, listChats, sendMessage } from '../api/chats';
import { speak } from '../utils/speak';

const ChatPage = () => {
  const { chatId } = useParams();
  const { logout } = useAuth();
  const navigate = useNavigate();
  // useNavigate() returns a new function after every route change. Callbacks
  // that effects depend on read it from a ref, so changing chats doesn't
  // re-run the list/thread effects (extra GET /api/chats on every click).
  const navigateRef = useRef(navigate);
  useEffect(() => {
    navigateRef.current = navigate;
  }, [navigate]);

  const [chats, setChats] = useState([]);
  const [chatsStatus, setChatsStatus] = useState('loading');
  const [chatsError, setChatsError] = useState('');

  const [messages, setMessages] = useState([]);
  const [threadStatus, setThreadStatus] = useState('idle');
  const [threadError, setThreadError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState('');

  const sendingRef = useRef(false); // blocks a second send in the same tick
  const activeChatIdRef = useRef(chatId ?? null);
  const loadedChatIdRef = useRef(null); // chat whose messages are already in state
  const audioRef = useRef(null);
  const recoveringRef = useRef(false); // reloading a chat after a send timed out

  const stopVoice = useCallback(() => {
    audioRef.current?.pause();
    audioRef.current = null;
    window.speechSynthesis?.cancel();
  }, []);

  // Voice for a NEW reply only. Called from the send handler, never from an
  // effect, so opening a chat or reloading the page never speaks.
  const playReply = useCallback((text, audioSrc) => {
    stopVoice();
    if (!audioSrc) {
      speak(text);
      return;
    }
    const audio = new Audio(audioSrc);
    audioRef.current = audio;
    audio.play().catch(() => {
      if (!speak(text)) setSendError('Failed to play audio');
    });
  }, [stopVoice]);

  // Returns true if the error was a 401 (session over) and was handled.
  const handleAuthError = useCallback((err) => {
    if (err?.response?.status !== 401) return false;
    stopVoice();
    logout();
    navigateRef.current('/');
    return true;
  }, [logout, stopVoice]);

  // Stop any voice when leaving the page.
  useEffect(() => stopVoice, [stopVoice]);

  // Sidebar: my recent chats.
  const loadChats = useCallback(async () => {
    setChatsStatus('loading');
    setChatsError('');
    try {
      setChats(await listChats());
      setChatsStatus('ready');
    } catch (err) {
      if (handleAuthError(err)) return;
      setChatsError(errorMessage(err, 'Failed to load chats'));
      setChatsStatus('error');
    }
  }, [handleAuthError]);

  useEffect(() => {
    loadChats();
  }, [loadChats]);

  // Thread: load history when the chat in the URL changes. No voice here.
  useEffect(() => {
    activeChatIdRef.current = chatId ?? null;
    if (!chatId) {
      stopVoice();
      loadedChatIdRef.current = null;
      setMessages([]);
      setThreadStatus('idle');
      return undefined;
    }
    if (loadedChatIdRef.current === chatId) return undefined; // created by this page's send
    stopVoice();
    let cancelled = false;
    setMessages([]);
    setThreadStatus('loading');
    setThreadError('');
    getChat(chatId)
      .then((data) => {
        if (cancelled) return;
        loadedChatIdRef.current = chatId;
        setMessages(data.messages);
        setThreadStatus('ready');
        if (recoveringRef.current) {
          // After a send timeout: clear the notice if the reply has been saved.
          recoveringRef.current = false;
          setSendError(
            data.messages.at(-1)?.role === 'model'
              ? ''
              : 'The mentor is still working on it. Open this chat again in a moment to see the reply.'
          );
        }
      })
      .catch((err) => {
        if (cancelled || handleAuthError(err)) return;
        const status = err?.response?.status;
        setThreadError(status === 404 || status === 400 ? 'Chat not found.' : errorMessage(err, 'Failed to load chat'));
        setThreadStatus('error');
      });
    return () => {
      cancelled = true;
    };
  }, [chatId, reloadKey, handleAuthError, stopVoice]);

  const retryThread = () => {
    loadedChatIdRef.current = null;
    setReloadKey((k) => k + 1);
  };

  const openChat = (id) => {
    if (id === chatId) return;
    setSendError('');
    navigate(`/chat/${id}`);
  };

  const newChat = () => {
    if (!chatId) return;
    setSendError('');
    navigate('/chat');
  };

  const handleSend = async (content) => {
    if (sendingRef.current) return false;
    sendingRef.current = true;
    setSending(true);
    setSendError('');

    const temp = { _id: `temp-${Date.now()}`, role: 'user', content, createdAt: new Date().toISOString(), pending: true };
    setMessages((prev) => [...prev, temp]);

    let id = chatId ?? null;
    let created = false;
    try {
      // First message of a new chat creates the chat.
      if (!id) {
        const chat = await createChat();
        id = chat._id;
        created = true;
        activeChatIdRef.current = id;
        loadedChatIdRef.current = id;
        setChats((prev) => [chat, ...prev]);
        navigate(`/chat/${id}`, { replace: true });
      }

      const data = await sendMessage(id, content);
      setChats((prev) => [data.chat, ...prev.filter((c) => c._id !== id)]);
      if (activeChatIdRef.current !== id) return true; // user moved on: sidebar only

      const audioSrc = data.audio ? `data:audio/mpeg;base64,${data.audio}` : null;
      setMessages((prev) => [
        ...prev.filter((m) => m._id !== temp._id),
        data.userMessage,
        { ...data.modelMessage, audio: audioSrc },
      ]);
      playReply(data.modelMessage.content, audioSrc);
      return true;
    } catch (err) {
      if (handleAuthError(err)) return false;
      const stillHere = activeChatIdRef.current === id;

      if (id && isTimeout(err)) {
        // The backend may still save the reply: reload the chat to pick it up.
        if (stillHere) {
          setSendError('The reply is taking longer than expected. Reloading this chat…');
          recoveringRef.current = true;
          retryThread();
        }
        loadChats();
        return true;
      }

      if (stillHere) {
        setMessages((prev) => prev.filter((m) => m._id !== temp._id));
        setSendError(errorMessage(err, 'Failed to send message'));
      }
      if (created && id) {
        // Don't leave an empty chat behind after a failed first message.
        deleteChat(id).catch(() => {});
        setChats((prev) => prev.filter((c) => c._id !== id));
        if (stillHere) {
          loadedChatIdRef.current = null;
          activeChatIdRef.current = null;
          navigate('/chat', { replace: true });
        }
      }
      return false;
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  };

  const handleDelete = async (chat) => {
    if (!window.confirm(`Delete "${chat.title}"? This cannot be undone.`)) return;
    try {
      await deleteChat(chat._id);
      setChats((prev) => prev.filter((c) => c._id !== chat._id));
      if (chat._id === chatId) {
        loadedChatIdRef.current = null;
        setSendError('');
        navigate('/chat');
      }
    } catch (err) {
      if (handleAuthError(err)) return;
      setChatsError(errorMessage(err, 'Failed to delete chat'));
      setChatsStatus('error');
    }
  };

  const activeTitle = chatId ? chats.find((c) => c._id === chatId)?.title || 'Chat' : 'New chat';

  return (
    <div className="h-screen flex flex-col">
      <Header />
      <main className="flex-1 min-h-0 flex flex-col md:flex-row bg-gray-100">
        <ChatSidebar
          chats={chats}
          status={chatsStatus}
          error={chatsError}
          activeChatId={chatId}
          onNewChat={newChat}
          onOpen={openChat}
          onDelete={handleDelete}
          onRetry={loadChats}
          disabled={sending}
        />
        <ChatThread
          title={activeTitle}
          messages={messages}
          status={threadStatus}
          error={threadError}
          onRetry={chatId ? retryThread : undefined}
          sending={sending}
          sendError={sendError}
          onSend={handleSend}
        />
      </main>
    </div>
  );
};

export default ChatPage;
