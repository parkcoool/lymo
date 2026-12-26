// Only public track labels are indexed. Normalize width, case and emoji
// presentation before separating words from punctuation.
function normalize(text: string) {
  return text.normalize("NFKC").toLowerCase().replace(/[\uFE0E\uFE0F]/gu, "");
}

export function catalogWords(text: string) {
  return normalize(text).match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
}

export function symbolKey(label: string) {
  const normalized = normalize(label).replace(/\s/gu, "");
  return normalized.length <= 240 && /^[\p{P}\p{S}]+$/u.test(normalized) ? "#" + normalized : undefined;
}

// A punctuation-only token between words can be a separator. Preserve
// groups at either edge, including names like "? and the Mysterians".
function labelKeys(text: string) {
  const label = normalize(text).trim();
  const literal = symbolKey(label);
  const parts = label.split(/\s+/u);
  const words = catalogWords(label);
  if (literal) return {
    literal, words, first: undefined, last: undefined,
    exact: parts.length > 1 ? "@" + literal : literal,
  };
  const start = parts.findIndex(part => !symbolKey(part));
  let end = parts.length - 1;
  while (end >= 0 && symbolKey(parts[end])) end--;
  const first = symbolKey(parts.slice(0, Math.max(0, start)).join(""));
  const last = symbolKey(parts.slice(end + 1).join(""));
  const joined = words.join("");
  const exact = first || last ? ":" + JSON.stringify([first, joined, last]) : "=" + joined;
  return { literal, words, first, last, exact };
}

export function catalogQuery(query: string) {
  const { words, literal, first, last, exact } = labelKeys(query);
  const longest = words.reduce((best, word) => word.length > best.length ? word : best, "");
  const edge = first ?? last;
  const prefix = literal ? (literal !== exact ? literal : undefined)
    : edge ? "^" + edge : Array.from(longest).slice(0, 12).join("");
  const matches = (title: string, artists: string[]) => {
    const names = [title, ...artists];
    if (literal) return names.some(name => symbolKey(name) === literal) ||
      (exact !== literal && catalogTerms(title, artists).includes(exact));
    if (edge) {
      const symbols = names.flatMap(name => {
        const keys = labelKeys(name);
        return [keys.literal, keys.first, keys.last];
      });
      if ((first && !symbols.includes(first)) || (last && !symbols.includes(last))) return false;
    }
    const text = catalogWords(names.join(" ")).join("");
    return words.length > 0 && (words.every(word => text.includes(word)) || catalogTerms(title, artists).includes(exact));
  };
  return { exact, prefix, hasSymbol: !!(literal || edge), matches };
}

export function catalogTerms(title: string, artists: string[]) {
  const terms = new Set<string>();
  const labels = [title, ...artists.slice(0, 8)].map(label => label.slice(0, 240));
  const add = (text: string, pair: boolean) => {
    const { literal, first, last, words, exact } = labelKeys(text);
    // Separate compound symbol keys from single-label keys. A literal
    // punctuation character must never act as a field delimiter.
    if (literal) {
      terms.add(pair ? "@" + literal : literal);
      if (!pair) terms.add("^" + literal);
    } else {
      if (first) terms.add("^" + first);
      if (last) terms.add("^" + last);
      terms.add(exact);
      if (words.length) terms.add("=" + words.join(""));
    }
  };
  for (const label of labels) add(label, false);
  for (const artist of [labels.slice(1).join(" ").slice(0, 240), ...labels.slice(1)]) {
    if (!artist) continue;
    add(labels[0] + " " + artist, true);
    add(artist + " " + labels[0], true);
  }
  const words = labels.flatMap(label => {
    const parts = catalogWords(label);
    return [...parts, parts.join("")];
  });
  // Bound the Firestore entries per summary and avoid splitting surrogate pairs.
  for (const word of words) {
    if (!word) continue;
    terms.add(word);
    let prefix = "";
    for (const ch of Array.from(word).slice(0, 12)) {
      prefix += ch;
      terms.add(prefix);
    }
    if (terms.size >= 180) break;
  }
  return [...terms].slice(0, 192);
}
