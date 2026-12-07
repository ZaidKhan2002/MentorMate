const logError = require('../utils/logError');

// 404 for unknown routes.
const notFound = (req, res) => {
  res.status(404).json({ error: 'Not found' });
};

// Last-resort handler: logs details server-side, sends only generic messages.
const errorHandler = (err, req, res, _next) => {
  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Malformed JSON body' });
  }
  if (err && err.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Request body too large' });
  }
  logError(`${req.method} ${req.path}`, err);
  if (res.headersSent) return undefined;
  return res.status(500).json({ error: 'Internal server error' });
};

module.exports = { notFound, errorHandler };
