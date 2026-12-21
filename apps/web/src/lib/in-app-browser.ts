/**
 * Apps whose built-in browser Google refuses to sign in from
 * (`disallowed_useragent`), by a token in their user agent. Order matters:
 * Instagram and Messenger also carry Facebook's tokens.
 */
const IN_APP_BROWSERS: readonly { app: string; pattern: RegExp }[] = [
  { app: "LINE", pattern: /\bLine\/\d/i },
  { app: "Instagram", pattern: /\bInstagram\b/ },
  { app: "Messenger", pattern: /MessengerForiOS|Orca-Android|MessengerLite/ },
  { app: "Facebook", pattern: /\bFBAN\/|\bFBAV\/|\bFB_IAB\// },
  { app: "TikTok", pattern: /musical_ly|BytedanceWebview|\bTikTok\b/i },
  { app: "X", pattern: /\bTwitter\b/i },
  { app: "WeChat", pattern: /MicroMessenger/ },
  // Any other app's Android WebView marks itself with `wv`.
  { app: "แอปนี้", pattern: /;\s*wv\)/ },
];

/** The app whose built-in browser this user agent is, or null for a real browser. */
export function inAppBrowser(userAgent: string): string | null {
  return IN_APP_BROWSERS.find(({ pattern }) => pattern.test(userAgent))?.app ?? null;
}

/**
 * A link that leaves the app for the phone's own browser, where one exists:
 * LINE opens `openExternalBrowser=1` outside itself, and Android hands an
 * `intent:` link to the default browser. iOS apps offer no such link.
 */
export function externalBrowserLink(url: string, userAgent: string): string | null {
  const target = new URL(url);
  if (/\bLine\/\d/i.test(userAgent)) {
    target.searchParams.set("openExternalBrowser", "1");
    return target.href;
  }
  if (/Android/.test(userAgent)) {
    const path = `${target.host}${target.pathname}${target.search}`;
    return `intent://${path}#Intent;scheme=${target.protocol.slice(0, -1)};end`;
  }
  return null;
}
