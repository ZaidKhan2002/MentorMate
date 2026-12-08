// Logs server-side errors without leaking secrets. Axios errors carry the
// request config (including API-key headers and the prompt), so only a
// summary is logged: HTTP status, axios code, and the upstream error
// code/type (not its text).
const upstreamReason = (data) => {
  let body = data;
  // TTS uses responseType 'arraybuffer', so error bodies arrive as bytes.
  if (body && (Buffer.isBuffer(body) || body instanceof ArrayBuffer)) {
    try {
      body = JSON.parse(Buffer.from(body).toString('utf8'));
    } catch {
      return '';
    }
  }
  const e = body && typeof body === 'object' ? body.error : null;
  if (!e || typeof e !== 'object') return '';
  return [e.status, e.code, e.type].filter((v) => v !== undefined && v !== null && v !== '').join('/');
};

// One-line, secret-free description of an error.
const summarizeError = (err) => {
  if (err && err.isAxiosError) {
    const status = err.response ? err.response.status : 'no-response';
    const reason = err.response ? upstreamReason(err.response.data) : '';
    return `status=${status} code=${err.code || ''} ${reason}`.trim();
  }
  return err && err.message ? err.message : String(err);
};

const logError = (context, err) => {
  if (err && err.isAxiosError) {
    console.error(`[${context}] upstream request failed: ${summarizeError(err)}`);
    return;
  }
  console.error(`[${context}]`, err && err.stack ? err.stack : err);
};

module.exports = logError;
module.exports.summarizeError = summarizeError;
