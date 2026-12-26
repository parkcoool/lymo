// A single-component BlurHash carries the average sRGB color in digits 2..5.
// Expo computes it on a background thread from the thumbnail already on screen.
const digits = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz#$%*+,-.:;=?@[]^_{|}~";

export function coverTone(value?: string | null) {
  if (!value || !value.startsWith("00") || value.length !== 6) return;
  let rgb = 0;
  for (const ch of value.slice(2)) {
    const digit = digits.indexOf(ch);
    if (digit < 0) return;
    rgb = rgb * digits.length + digit;
  }
  if (rgb <= 0xffffff) return "#" + rgb.toString(16).padStart(6, "0");
}

// Catalog art is HTTPS. The local listener supplies only an inline thumbnail.
// Never interpret an external catalog value as a path on the user's device.
export function coverUri(value?: string | null) {
  const uri = value?.trim();
  if (!uri || uri.length > 1_400_000) return;
  if (/^data:image\/(?:webp|jpe?g|png);base64,/i.test(uri)) return uri;
  if (uri.length <= 4096 && /^https:\/\/[^\s]+$/i.test(uri)) return uri;
}
