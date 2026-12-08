// Validates req[source] ('body' or 'params') against a zod schema.
// For the body, req.body is replaced with the parsed (trimmed) value.
const validate = (schema, source = 'body') => (req, res, next) => {
  const result = schema.safeParse(req[source]);
  if (!result.success) {
    return res.status(400).json({
      error: 'Invalid input',
      details: result.error.issues.map((issue) => ({
        field: issue.path.join('.') || source,
        message: issue.message,
      })),
    });
  }
  if (source === 'body') req.body = result.data;
  return next();
};

module.exports = validate;
