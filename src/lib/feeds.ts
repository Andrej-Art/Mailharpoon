// Switches for external feeds the running service queries.
//
// OPENPHISH_ENABLED: on unless set to 0, false, no or off. When off, the service neither queries the
// OpenPhish feed in checks nor counts it for the home page or the trend list, and the texts do not
// name it as a running source. Training, the weekly evaluation and published figures are unaffected.
export function openPhishEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return !["0", "false", "no", "off"].includes((env.OPENPHISH_ENABLED ?? "").trim().toLowerCase());
}
