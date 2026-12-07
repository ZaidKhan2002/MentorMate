import { useEffect, useState } from 'react';
import axios from 'axios';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/auth-context';
import Header from '../components/common/Header';
import Footer from '../components/common/Footer';
import ChatPanel from '../components/features/ChatPanel';
import { BASE_URL } from '../constants/constant';

const ChatPage = () => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [messages, setMessages] = useState([]);
  const [error, setError] = useState('');

  useEffect(() => {
    const fetchMessages = async () => {
      try {
        const token = localStorage.getItem('token');
        if (!token) return;
        const response = await axios.get(`${BASE_URL}/messages`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        setMessages(response.data);
      } catch (err) {
        if (err.response?.status === 401) {
          logout();
          navigate('/');
          return;
        }
        setError('Failed to load messages');
      }
    };
    fetchMessages();
  }, [logout, navigate]);

  return (
    <div className="min-h-screen flex flex-col">
      <Header />
      {error && <p className="text-red-500 text-sm text-center pt-3">{error}</p>}
      <main className="flex-grow p-4 flex flex-col md:flex-row gap-4">
        <ChatPanel
          title={`User: ${user?.username || 'You'}`}
          isUser={true}
          messages={messages}
          setMessages={setMessages}
        />
        <ChatPanel
          title="Mentor"
          isUser={false}
          messages={messages}
          setMessages={setMessages}
        />
      </main>
      <Footer />
    </div>
  );
};

export default ChatPage;
