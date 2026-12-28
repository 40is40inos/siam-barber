export type Device = { device: "phone" | "tablet" | "computer" | null; os: string | null };

/**
 * Rough device type and system from the User-Agent, for the barber's insights. The User-Agent itself is
 * not stored. iPads usually present themselves as Macs, so most of them count as "mac" computers.
 */
export function deviceOf(userAgent: string | null): Device {
  const ua = userAgent ?? "";
  if (/iPhone|iPod/.test(ua)) return { device: "phone", os: "iphone" };
  if (/iPad/.test(ua)) return { device: "tablet", os: "ipad" };
  if (/Android/.test(ua)) return { device: /Mobile/.test(ua) ? "phone" : "tablet", os: "android" };
  if (/Windows/.test(ua)) return { device: "computer", os: "windows" };
  if (/Macintosh/.test(ua)) return { device: "computer", os: "mac" };
  if (/Linux|CrOS/.test(ua)) return { device: "computer", os: "linux" };
  return { device: null, os: null };
}
