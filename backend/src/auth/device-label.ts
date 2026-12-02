export const DEVICE_LABEL_MAX_LENGTH = 80
export const UNKNOWN_DEVICE_LABEL = "Unknown device"

const BROWSERS: Array<[RegExp, string]> = [
  [/(?:Edg|EdgA|EdgiOS)\//, "Edge"],
  [/(?:OPR|Opera)\//, "Opera"],
  [/(?:Firefox|FxiOS)\//, "Firefox"],
  [/(?:Chrome|CriOS)\//, "Chrome"],
  [/Safari\//, "Safari"],
]

const SYSTEMS: Array<[RegExp, string]> = [
  [/iPhone/, "iPhone"],
  [/iPad/, "iPad"],
  [/Android/, "Android"],
  [/Windows/, "Windows"],
  [/Mac OS X|Macintosh/, "Mac"],
  [/CrOS/, "Chromebook"],
  [/Linux/, "Linux"],
]

/**
 * Builds a short, human-readable device name such as "Chrome on Windows" from
 * a User-Agent header. Only coarse browser and system names are kept so that no
 * detailed fingerprint is stored.
 */
export function describeDevice(userAgent: string | undefined): string {
  if (userAgent === undefined || userAgent === "") return UNKNOWN_DEVICE_LABEL
  const browser = BROWSERS.find(([pattern]) => pattern.test(userAgent))?.[1]
  const system = SYSTEMS.find(([pattern]) => pattern.test(userAgent))?.[1]
  if (browser !== undefined && system !== undefined) {
    return `${browser} on ${system}`
  }
  return browser ?? system ?? UNKNOWN_DEVICE_LABEL
}
