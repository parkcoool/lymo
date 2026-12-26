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

// Keep the field boundary even when a symbol name contains spaces. For
// example "! !! ? Love" matches "!!!" + "? Love", but not "!" + "!!? Love".
function pairMatches(label: string, titles: string[], artists: string[]) {
  const canonical = (field: string) => symbolKey(field) ?? normalize(field).trim().replace(/\s+/gu, " ");
  const songs = new Set(titles.map(canonical));
  const names = new Set(artists.map(canonical));
  const query = normalize(label).trim().replace(/\s+/gu, " ");
  for (let i = query.indexOf(" "); i >= 0; i = query.indexOf(" ", i + 1)) {
    const a = canonical(query.slice(0, i));
    const b = canonical(query.slice(i + 1));
    if ((songs.has(a) && names.has(b)) || (songs.has(b) && names.has(a))) return true;
  }
  return false;
}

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

// Word boundaries are often absent from Korean, Japanese and Chinese
// names. A pair can narrow the candidate set. Verify every full word below.
const cjkPair = /^[\p{Script=Hangul}\p{Script=Han}\p{Script_Extensions=Hiragana}\p{Script_Extensions=Katakana}]{2}$/u;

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
  // Keep the candidate list deterministic before applying the query limit.
  const size = (word: string) => Array.from(word).length;
  const key = (word: string) => Array.from(word).slice(0, 12).join("");
  const ranked = [...new Set(words)].sort((a, b) => size(b) - size(a) || (a < b ? -1 : a > b ? 1 : 0));
  const longest = ranked[0] ?? "";
  // For equally long title and artist fragments either one can be the
  // leading word. Don't let lexical order discard the other on later pages.
  const leaders = ranked.filter(word => size(word) === size(longest));
  const leadingKeys = [...new Set(leaders.map(key))].slice(0, 30);
  const edge = first ?? last;
  const prefix = literal ? (literal !== exact ? literal : undefined)
    : edge ? "^" + edge : key(longest);
  const prefixes = new Set<string>();
  if (prefix) prefixes.add(prefix);
  if (!literal && !edge) {
    // Either part of a title + artist search can be a substring. Query all
    // useful prefixes together so a track matching several counts once.
    for (const word of ranked) prefixes.add(key(word));
    for (const word of ranked) {
      const pair = Array.from(word).slice(0, 2).join("");
      if (cjkPair.test(pair)) prefixes.add("~" + pair);
    }
  }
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
  // Use the actual labels for ranking. The bounded index may contain a
  // different matching key when a long title leaves no space for an artist.
  const startsWithWord = (title: string, artists: string[]) => {
    if (!longest) return true;
    const { titles, guests } = catalogCredits(title, artists);
    return [...titles, ...artists, ...guests].some(label => {
      const parts = catalogWords(label);
      const compact = parts.join("");
      return leaders.some(lead => compact.startsWith(lead) || parts.some(word => word.startsWith(lead)));
    });
  };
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
        const credits = [...artists, artists.join(" "), ...guests];
        return variants.some(v => pairMatches(v.label, titles, credits));
      }
    }
    // A substring can span words inside one name, never two alternate
    // titles. A complete artist + title run still has an explicit pair key.
    const fields = names.map(name => catalogWords(name).join(""));
    return words.length > 0 && (words.every(word => fields.some(text => text.includes(word))) ||
      exacts.some(key => catalogTerms(title, artists).includes(key)));
  };
  return { exact, prefix, exacts: [...new Set(exacts)].slice(0, 30),
    leadingKeys, prefixes: [...prefixes].slice(0, 30), hasSymbol: !!(literal || edge), startsWithWord, matches };
}

export function catalogTerms(title: string, artists: string[]) {
  const terms = new Set<string>();
  // Parse complete credits first. Truncating a long title early can cut off
  // the closing parenthesis and lose the short title and its exact keys.
  const parsed = catalogCredits(title, artists.slice(0, 8));
  const limit = (label: string) => normalize(label).slice(0, 240).replace(/[\uD800-\uDBFF]$/u, "");
  const labels = [title, ...artists.slice(0, 8)].map(limit);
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
  const guests = parsed.guests.map(limit);
  const titles = parsed.titles.map(limit);
  for (const guest of guests) add(guest);
  const credits = new Set([...labels.slice(1), ...guests, limit(labels.slice(1).join(" "))]);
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
  // Exact names, credit boundaries and indexable prefixes take priority.
  // Grow linearly in the label length within the existing field cap.
  for (const label of labels) {
    const letters = Array.from(catalogWords(label).join(""));
    for (let i = 1; i < letters.length && terms.size < 192; i++) {
      const pair = letters[i - 1] + letters[i];
      if (cjkPair.test(pair)) terms.add("~" + pair);
    }
  }
  return [...terms].slice(0, 192);
}
