import axios from 'axios';
import { BASE_URL } from '../constants/constant';

// Sending waits for Gemini (with retries) and TTS. Backend worst case with
// default settings is ~79 s (3 x 20 s Gemini + ~3.5 s backoff + 15 s TTS),
// so the client waits longer than that before giving up.
export const SEND_TIMEOUT_MS = 100000;
const DEFAULT_TIMEOUT_MS = 15000;

const authHeaders = () => ({ Authorization: `Bearer ${localStorage.getItem('token')}` });
const opts = (timeout = DEFAULT_TIMEOUT_MS) => ({ headers: authHeaders(), timeout });

export const listChats = () => axios.get(`${BASE_URL}/chats`, opts()).then((r) => r.data.chats);

export const getChat = (id) => axios.get(`${BASE_URL}/chats/${id}`, opts()).then((r) => r.data);

export const createChat = () => axios.post(`${BASE_URL}/chats`, null, opts()).then((r) => r.data.chat);

export const sendMessage = (id, content) =>
  axios.post(`${BASE_URL}/chats/${id}/messages`, { content }, opts(SEND_TIMEOUT_MS)).then((r) => r.data);

export const deleteChat = (id) => axios.delete(`${BASE_URL}/chats/${id}`, opts());

export const isTimeout = (err) => err?.code === 'ECONNABORTED' || err?.code === 'ETIMEDOUT';

export const errorMessage = (err, fallback) => err?.response?.data?.error || fallback;
