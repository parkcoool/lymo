// Equivalent to the player's groupLyricsIntoSections. The first occurrence
// of the smallest valid end at or beyond this line owns the original note.
// A final-line break is invalid and the tail uses the original array length.
export function noteIndex(breaks: number[], line: number, count: number) {
  let next = count - 1;
  let index = breaks.length;
  breaks.forEach((end, i) => {
    if (Number.isInteger(end) && end >= line && end < next) {
      next = end;
      index = i;
    }
  });
  return index;
}
