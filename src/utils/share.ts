export const SHARE_ATTRIBUTION = '— Shared via Mushaf Al-Qari';

export function withShareAttribution(content: string): string {
  return `${content.trim()}\n\n${SHARE_ATTRIBUTION}`;
}
