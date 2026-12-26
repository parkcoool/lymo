import { catalogCredits } from "../utils/trackMatch";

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

const symbolPair = (a: string, b: string) => "@" + JSON.stringify([a, b]);

function pairKeys(text: string) {
  const parts = normalize(text).trim().split(/\s+/u);
  const keys: string[] = [];
  for (let i = 1; i < parts.length; i++) {
    const a = symbolKey(parts.slice(0, i).join(""));
    const b = symbolKey(parts.slice(i).join(""));
    if (a && b) keys.push(symbolPair(a, b));
  }
  return keys;
}

export function catalogQuery(query: string) {
  // Treat a stand-alone dash inside a query as a potential separator. Keep
  // both spellings so an actual dash in a title or band name remains valid.
  const stripped = query.trim().replace(/\s+[-–—]\s+/gu, " ");
  const variants = [...new Set([stripped, query.trim()])].map(label => {
    const keys = labelKeys(label);
    const pairs = keys.literal ? pairKeys(label) : [];
    return { ...keys, label, pairs };
  });
  const { words, literal, first, last } = variants[0];
  const exacts = variants.flatMap(v => v.pairs.length ? v.pairs : [v.exact]);
  const exact = exacts[0];
  const longest = words.reduce((best, word) => word.length > best.length ? word : best, "");
  const edge = first ?? last;
  const prefix = literal ? (literal !== exact ? literal : undefined)
    : edge ? "^" + edge : Array.from(longest).slice(0, 12).join("");
  const prefixes = new Set<string>();
  if (prefix) prefixes.add(prefix);
  for (const v of variants) {
    const side = v.first ?? v.last;
    if (v.literal && v.pairs.length) {
      prefixes.add(v.literal);
      // The compact pair key covers every split, including the older index
      // and queries with more than 30 possible boundaries. Verify below.
      prefixes.add("@" + v.literal);
    }
    if (side) {
      prefixes.add("^" + side);
      prefixes.add(side); // Older summaries have only the literal key.
    }
  }
  const matches = (title: string, artists: string[]) => {
    const { titles, guests } = catalogCredits(title, artists);
    const names = [...titles, ...artists, ...guests];
    if (literal) {
      const indexed = catalogTerms(title, artists);
      return exacts.some(key => indexed.includes(key)) ||
        variants.some(v => names.some(name => symbolKey(name) === v.literal));
    }
    if (edge) {
      const symbols = names.flatMap(name => {
        const keys = labelKeys(name);
        return [keys.literal, keys.first, keys.last];
      });
      if (!variants.some(v => (!v.first || symbols.includes(v.first)) && (!v.last || symbols.includes(v.last)))) {
        // Two adjacent symbol labels may look like one. Only join them
        // when the query actually has a space at the field boundary.
        const clean = (label: string) => normalize(label).trim().replace(/\s+/gu, " ");
        const credits = [...artists, artists.join(" "), ...guests];
        return variants.some(v => titles.some(name => credits.some(artist =>
          clean(v.label) === clean(name + " " + artist) || clean(v.label) === clean(artist + " " + name))));
      }
    }
    const text = catalogWords(names.join(" ")).join("");
    return words.length > 0 && (words.every(word => text.includes(word)) ||
      exacts.some(key => catalogTerms(title, artists).includes(key)));
  };
  return { exact, prefix, exacts: [...new Set(exacts)].slice(0, 30),
    prefixes: [...prefixes], hasSymbol: !!(literal || edge), matches };
}

export function catalogTerms(title: string, artists: string[]) {
  const terms = new Set<string>();
  const labels = [title, ...artists.slice(0, 8)].map(label => label.slice(0, 240));
  const add = (text: string, pair?: [string, string]) => {
    const { literal, first, last, words, exact } = labelKeys(text);
    // Separate compound symbol keys from single-label keys. A literal
    // punctuation character must never act as a field delimiter.
    if (literal) {
      if (pair) {
        const a = symbolKey(pair[0]);
        const b = symbolKey(pair[1]);
        if (a && b) {
          terms.add(symbolPair(a, b));
          terms.add("@" + literal);
        }
      } else {
        terms.add(literal);
        terms.add("^" + literal);
      }
    } else {
      if (first) terms.add("^" + first);
      if (last) terms.add("^" + last);
      terms.add(exact);
      if (words.length) terms.add("=" + words.join(""));
    }
  };
  for (const label of labels) add(label);
  // Providers often collapse multiple credits into a single label. Reserve
  // exact entries for symbol-only artists before spending the prefix budget.
  const { titles, guests } = catalogCredits(labels[0], labels.slice(1));
  for (const guest of guests) add(guest);
  const credits = new Set([...guests, labels.slice(1).join(" ").slice(0, 240), ...labels.slice(1)]);
  for (const name of titles) {
    add(name);
    for (const artist of credits) {
      if (!artist) continue;
      add(name + " " + artist, [name, artist]);
      add(artist + " " + name, [artist, name]);
    }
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
