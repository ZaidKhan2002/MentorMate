const { z } = require('zod');

const email = z.string().trim().pipe(z.email({ error: 'Enter a valid email address' }));

const signupSchema = z.object({
  username: z.string().trim().min(3, 'Username must be 3-30 characters').max(30, 'Username must be 3-30 characters'),
  email,
  password: z.string().min(8, 'Password must be at least 8 characters').max(128, 'Password must be at most 128 characters'),
});

// Login checks only that a password was given; the 8-char rule is for signup.
const loginSchema = z.object({
  email,
  password: z.string().min(1, 'Password is required'),
});

const messageSchema = z.object({
  text: z.string().trim().min(1, 'Message must be 1-2000 characters').max(2000, 'Message must be 1-2000 characters'),
});

module.exports = { signupSchema, loginSchema, messageSchema };
