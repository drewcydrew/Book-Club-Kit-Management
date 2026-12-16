const { HttpError } = require('./http');

// Counts events per key in memory, so the limit is per API instance and clears on restart.
function rateLimit({ max, windowMs, message }) {
  const counts = new Map();
  function current(key) {
    const now = Date.now();
    if (counts.size > 10000) for (const [other, entry] of counts) if (entry.until <= now) counts.delete(other);
    const entry = counts.get(key);
    if (entry && entry.until > now) return entry;
    const fresh = { count: 0, until: now + windowMs };
    counts.set(key, fresh);
    return fresh;
  }
  return {
    check(key) { if (current(key).count >= max) throw new HttpError(429, message); },
    add(key) { current(key).count += 1; },
  };
}

module.exports = { rateLimit };
