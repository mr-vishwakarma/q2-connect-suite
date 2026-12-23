/**
 * Escapes regex metacharacters and caps query string length to prevent ReDoS attacks.
 * @param {unknown} input
 * @param {number} [maxLength=100]
 * @returns {string}
 */
function escapeRegex(input, maxLength = 100) {
  if (input === null || input === undefined) return '';
  const limit = Number.isFinite(maxLength) && maxLength > 0 ? maxLength : 100;
  const trimmed = String(input).trim().slice(0, limit);
  if (!trimmed) return '';
  return trimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

module.exports = { escapeRegex };
