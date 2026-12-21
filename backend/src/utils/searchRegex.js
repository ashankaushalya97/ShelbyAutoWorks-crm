// Search boxes send what the user typed; treat it as plain text, never as a regex
// pattern ("+94" or "a(" would otherwise throw and return a 500).
const escapeRegex = (text) => String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const searchRegex = (q) => new RegExp(escapeRegex((q ?? '').trim()), 'i');

module.exports = { escapeRegex, searchRegex };
