export const korean = /^[가-힣][가-힣 .'-]{0,47}$/u;
export const latin = /^\p{Script=Latin}[\p{Script=Latin} .’'-]{0,47}$/u;
const headLetters = [
  "gkc", "kgc", "n", "dt", "td", "rl", "m", "bpv", "pb", "scz", "sc",
  "aeiouywh", "jgzs", "jc", "ct", "kcq", "td", "pf", "h",
];
const tailLetters = [
  "", "gkc", "gkc", "", "n", "", "", "td", "rl", "", "", "", "", "", "", "",
  "m", "bpf", "", "s", "s", "n", "j", "c", "k", "t", "pf", "h",
];

function roman(name: string) {
  return name.normalize("NFD").toLowerCase().replace(/[^\p{Script=Latin}]/gu, "");
}

// Printed bilingual names bypass the model. Match each vowel at its actual
// position, not just the consonant skeleton. ㅡ can represent a cluster (st).
const vowels = [
  ["a"], ["ae", "e"], ["ya"], ["yae", "ye"], ["eo", "u", "o"], ["e", "ae"],
  ["yeo", "yu"], ["ye"], ["o", "oh"], ["wa"], ["wae", "we"], ["oe", "we"],
  ["yo"], ["u", "oo", "ou", "woo"], ["wo", "weo"], ["we"], ["wi", "ui"],
  ["yu", "you"], ["eu", ""], ["ui"], ["i", "ee", "ie", "ea", "y"],
];

function printedSpelling(syllables: string, letters: string) {
  // Keep all plausible offsets for shared or doubled consonants. The set
  // stays bounded by the length of the name, even for repeated syllables.
  let offsets = new Set([0]);
  let previous = "";
  for (const char of syllables) {
    const value = char.charCodeAt(0) - 0xac00;
    const initial = Math.floor(value / 588);
    const head = headLetters[initial];
    const middle = vowels[Math.floor(value / 28) % 21];
    const final = value % 28;
    const tail = tailLetters[final];
    if (final && !tail) return false;
    const next = new Set<number>();
    for (const start of offsets) {
      const starts = initial === 11 || head === previous ? [start] : [];
      if (initial !== 11 && head.includes(letters[start])) {
        starts.push(start + 1);
        if (letters[start + 1] === letters[start]) starts.push(start + 2);
      }
      for (const pos of starts) {
        for (const vowel of middle) {
          if (!letters.startsWith(vowel, pos)) continue;
          const end = pos + vowel.length;
          if (!tail) next.add(end);
          else if (final === 21) {
            if (letters.startsWith("ng", end)) next.add(end + 2);
          } else if (tail.includes(letters[end])) next.add(end + 1);
        }
      }
    }
    if (!next.size) return false;
    offsets = next;
    previous = tail;
  }
  return offsets.has(letters.length) ||
    (!!previous && letters.endsWith("e") && offsets.has(letters.length - 1));
}

export function possibleSpelling(from: string, to: string, strict = false) {
  if (!latin.test(to)) return false;
  if (!korean.test(from)) return from.toLowerCase() === to.toLowerCase();
  const letters = roman(to);
  const syllables = from.replace(/[^가-힣]/gu, "");
  if (letters.length < Math.max(2, syllables.length) || letters.length > syllables.length * 5 + 1) return false;
  if (strict) return printedSpelling(syllables, letters);
  // A model must never be able to accept a different lead, missing guest,
  // or a name with incompatible sounds. Require syllable consonants in order,
  // sharing a final and the next initial where a single letter serves both.
  let cursor = 0;
  let previous = "";
  for (const char of syllables) {
    const offset = char.charCodeAt(0) - 0xac00;
    const head = headLetters[Math.floor(offset / 588)];
    const tail = tailLetters[offset % 28];
    if (!cursor && !head.includes(letters[0])) return false;
    for (const sounds of [head === previous || (cursor && head === headLetters[11]) ? "" : head, tail]) {
      if (!sounds) continue;
      while (cursor < letters.length && !sounds.includes(letters[cursor])) cursor++;
      if (cursor >= letters.length) return false;
      cursor++;
    }
    previous = tail;
  }
  return true;
}
