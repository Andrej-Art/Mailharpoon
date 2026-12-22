// The website's fonts, from files in this folder: a build needs no network, and no visitor's browser asks another host.
// Antonio is as Google Fonts serves it, IBM Plex as IBM's packages @ibm/plex-sans and @ibm/plex-mono hold it; no file is
// changed (SIL Open Font License, see NOTICE.md). The files here are preloaded; the other characters of IBM Plex and the
// fallbacks are in fonts.css. next/font reads these calls at build time, so every value has to be written out.
import localFont from "next/font/local";
import "./fonts.css";

export const antonio = localFont({
  src: [{ path: "./antonio-latin.woff2", weight: "200 500" }],
  variable: "--font-antonio", display: "swap", adjustFontFallback: false,
  declarations: [{ prop: "unicode-range", value: "U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD" }],
});
export const antonioExt = localFont({
  src: [{ path: "./antonio-latin-ext.woff2", weight: "200 500" }],
  variable: "--font-antonio-ext", display: "swap", adjustFontFallback: false,
  declarations: [{ prop: "unicode-range", value: "U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF" }],
});
export const plexSans = localFont({
  src: [{ path: "./IBMPlexSans-Regular-Latin1.woff2", weight: "400" }, { path: "./IBMPlexSans-Medium-Latin1.woff2", weight: "500" }],
  variable: "--font-plex-sans", display: "swap", adjustFontFallback: false,
  declarations: [{ prop: "unicode-range", value: "U+0020-007E, U+00A0-00FF, U+0131, U+0152-0153, U+02C6, U+02DA, U+02DC, U+2013-2014, U+2018-201A, U+201C-201E, U+2020-2022, U+2026, U+2030, U+2039-203A, U+2044, U+20AC, U+2122, U+2212, U+FB01-FB02" }],
});
export const plexMono = localFont({
  src: [{ path: "./IBMPlexMono-Regular-Latin1.woff2", weight: "400" }, { path: "./IBMPlexMono-Medium-Latin1.woff2", weight: "500" }],
  variable: "--font-plex-mono", display: "swap", adjustFontFallback: false,
  declarations: [{ prop: "unicode-range", value: "U+0020-007E, U+00A0-00FF, U+0131, U+0152-0153, U+02C6, U+02DA, U+02DC, U+2013-2014, U+2018-201A, U+201C-201E, U+2020-2022, U+2026, U+2030, U+2039-203A, U+2044, U+20AC, U+2122, U+2212, U+FB01-FB02" }],
});

/** For the class of <html>: defines the variables globals.css builds its font stacks from. */
export const fontVariables = [antonio, antonioExt, plexSans, plexMono].map((f) => f.variable).join(" ");
