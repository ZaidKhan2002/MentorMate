const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const config = require('../config/config');
const User = require('../models/User');

const INVALID_CREDENTIALS = 'Invalid email or password';
// Compared against when the email is unknown, so both failure paths do a
// bcrypt comparison and take similar time.
const DUMMY_HASH = bcrypt.hashSync('dummy-password-for-timing', 10);

const signToken = (user) => jwt.sign({ id: user._id }, config.jwtSecret, { expiresIn: config.jwtExpiresIn });

exports.signup = async (req, res) => {
  const { username, email, password } = req.body;
  try {
    const user = await User.create({ username, email, password });
    return res.status(201).json({ token: signToken(user), user: { id: user._id, username, email } });
  } catch (err) {
    if (err && err.code === 11000) {
      return res.status(409).json({ error: 'Account already exists' });
    }
    throw err;
  }
};

exports.login = async (req, res) => {
  const { email, password } = req.body;
  const user = await User.findOne({ email });
  const ok = await bcrypt.compare(password, user ? user.password : DUMMY_HASH);
  if (!user || !ok) {
    return res.status(401).json({ error: INVALID_CREDENTIALS });
  }
  return res.json({ token: signToken(user), user: { id: user._id, username: user.username, email: user.email } });
};
