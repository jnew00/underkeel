import { expect, test } from "vitest";
import { ipKey } from "./ip.ts";

test("IPv6 addresses in one /64 share a key; IPv4 addresses keep their own", () => {
  expect(ipKey("203.0.113.7")).toBe("203.0.113.7");
  expect(ipKey("2001:db8:12:3400::1")).toBe("2001:db8:12:3400::/64");
  expect(ipKey("2001:0DB8:0012:3400:aaaa:bbbb:cccc:dddd")).toBe("2001:db8:12:3400::/64");
  expect(ipKey("2001:db8::1")).toBe("2001:db8:0:0::/64");
  expect(ipKey("::1")).toBe("0:0:0:0::/64");
  expect(ipKey("::ffff:203.0.113.7")).toBe("203.0.113.7");
  expect(ipKey(undefined)).toBe("local");
});
