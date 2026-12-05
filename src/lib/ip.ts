/**
 * The key a client is rate-limited under: an IPv4 address whole, an IPv6 address by its /64, since
 * one subscriber is usually given a whole /64 and could otherwise use a fresh address per request.
 */
export function ipKey(ip: string | undefined): string {
  if (!ip) return "local";
  if (!ip.includes(":")) return ip;
  // IPv4 written inside IPv6 (::ffff:203.0.113.7).
  if (ip.includes(".")) return ip.slice(ip.lastIndexOf(":") + 1);
  const [head, tail] = ip.split("::");
  const h = head ? head.split(":") : [];
  const t = tail ? tail.split(":") : [];
  const groups = tail === undefined ? h : [...h, ...Array<string>(Math.max(0, 8 - h.length - t.length)).fill("0"), ...t];
  return `${groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, "").toLowerCase()).join(":")}::/64`;
}
