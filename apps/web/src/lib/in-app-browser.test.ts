import { describe, expect, test } from "bun:test";

import { externalBrowserLink, inAppBrowser } from "./in-app-browser";

const UA = {
  safari:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
  chromeAndroid:
    "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
  chromeIos:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1",
  desktop:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  lineIos:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Safari Line/14.19.0",
  lineAndroid:
    "Mozilla/5.0 (Linux; Android 14; SM-S918B Build/UP1A.231005.007; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36 Line/14.19.1/IAB",
  facebookIos:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/490.0.0.50.106;FBBV/652349524;FBDV/iPhone15,2;FBMD/iPhone;FBSN/iOS;FBSV/18.1;FBSS/3;FBID/phone;FBLC/th_TH;FBOP/5]",
  messengerIos:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/MessengerForiOS;FBAV/490.0.0.31.109;FBBV/652178375;FBDV/iPhone15,2]",
  instagramAndroid:
    "Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/AP2A.240905.003; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.6778.39 Mobile Safari/537.36 Instagram 356.0.0.41.101 Android (34/14; 420dpi; 1080x2400; Google/google; Pixel 8; shiba; shiba; th_TH; 659171392)",
  tiktokIos:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 musical_ly_37.5.0 JsSdk/2.0 NetType/WIFI Channel/App Store ByteLocale/th Region/TH",
  androidWebView:
    "Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/AP2A.240905.003; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.6778.39 Mobile Safari/537.36",
};

describe("inAppBrowser", () => {
  test("lets real browsers through", () => {
    for (const ua of [UA.safari, UA.chromeAndroid, UA.chromeIos, UA.desktop]) {
      expect(inAppBrowser(ua)).toBeNull();
    }
  });

  test("names the app whose built-in browser it is", () => {
    expect(inAppBrowser(UA.lineIos)).toBe("LINE");
    expect(inAppBrowser(UA.lineAndroid)).toBe("LINE");
    expect(inAppBrowser(UA.facebookIos)).toBe("Facebook");
    expect(inAppBrowser(UA.messengerIos)).toBe("Messenger");
    expect(inAppBrowser(UA.instagramAndroid)).toBe("Instagram");
    expect(inAppBrowser(UA.tiktokIos)).toBe("TikTok");
  });

  test("catches any other app's Android WebView", () => {
    expect(inAppBrowser(UA.androidWebView)).toBe("แอปนี้");
  });
});

describe("externalBrowserLink", () => {
  const url = "https://it3kings.com/login?to=%2Fme";

  test("asks LINE to open the page outside itself", () => {
    expect(externalBrowserLink(url, UA.lineIos)).toBe(
      "https://it3kings.com/login?to=%2Fme&openExternalBrowser=1",
    );
  });

  test("hands the page to Android's default browser", () => {
    expect(externalBrowserLink(url, UA.instagramAndroid)).toBe(
      "intent://it3kings.com/login?to=%2Fme#Intent;scheme=https;end",
    );
  });

  test("has no way out of an iOS app", () => {
    expect(externalBrowserLink(url, UA.facebookIos)).toBeNull();
  });
});
