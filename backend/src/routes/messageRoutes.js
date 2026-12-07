const express = require('express');
const { sendMessage, getMessages } = require('../controllers/messageController');
const authMiddleware = require('../middleware/authMiddleware');
const validate = require('../middleware/validate');
const { messageSchema } = require('../validation/schemas');

const router = express.Router();

router.post('/', authMiddleware, validate(messageSchema), sendMessage);
router.get('/', authMiddleware, getMessages);

module.exports = router;
