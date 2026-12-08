const express = require('express');
const { createChat, listChats, getChat, sendMessage, deleteChat } = require('../controllers/chatController');
const authMiddleware = require('../middleware/authMiddleware');
const validate = require('../middleware/validate');
const { sendLimiter } = require('../middleware/rateLimits');
const { chatIdParams, sendMessageSchema } = require('../validation/schemas');

const router = express.Router();

router.use(authMiddleware);

router.post('/', createChat);
router.get('/', listChats);
router.get('/:id', validate(chatIdParams, 'params'), getChat);
router.post('/:id/messages', sendLimiter, validate(chatIdParams, 'params'), validate(sendMessageSchema), sendMessage);
router.delete('/:id', validate(chatIdParams, 'params'), deleteChat);

module.exports = router;
