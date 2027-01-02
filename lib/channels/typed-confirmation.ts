/** Removing a WhatsApp number or a mailbox needs its own number / address typed out; spaces and capitals do not matter. */
const plain = (value: string | null | undefined) => (value ?? "").toLowerCase().replace(/[\s\u200e\u200f()-]/g, "").replace(/^00/, "+");

export function typedMatches(expected: string | null | undefined, typed: string | null | undefined): boolean {
  return plain(expected).length > 3 && plain(expected) === plain(typed);
}
