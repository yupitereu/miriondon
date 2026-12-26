type StartupImageEntry = {
  url: string;
  media: string;
};

const portraitMedia = (width: number, height: number, ratio: number) =>
  `screen and (device-width: ${width}px) and (device-height: ${height}px) and (-webkit-device-pixel-ratio: ${ratio}) and (orientation: portrait)`;

const landscapeMedia = (width: number, height: number, ratio: number) =>
  `screen and (device-width: ${width}px) and (device-height: ${height}px) and (-webkit-device-pixel-ratio: ${ratio}) and (orientation: landscape)`;

export const APPLE_STARTUP_IMAGES: StartupImageEntry[] = [
  // iPhone (Portrait)
  { url: '/splash/splash-1320x2868.png', media: portraitMedia(440, 956, 3) }, // iPhone 16 Pro Max
  { url: '/splash/splash-1206x2622.png', media: portraitMedia(402, 874, 3) }, // iPhone 16 Pro
  { url: '/splash/splash-1290x2796.png', media: portraitMedia(430, 932, 3) }, // iPhone 16 Plus / 15 Pro Max / 15 Plus / 14 Pro Max
  { url: '/splash/splash-1179x2556.png', media: portraitMedia(393, 852, 3) }, // iPhone 16 / 15 Pro / 15 / 14 Pro
  { url: '/splash/splash-1284x2778.png', media: portraitMedia(428, 926, 3) }, // iPhone 14 Plus / 13 Pro Max / 12 Pro Max
  { url: '/splash/splash-1170x2532.png', media: portraitMedia(390, 844, 3) }, // iPhone 14 / 13 / 13 Pro / 12 / 12 Pro
  { url: '/splash/splash-1125x2436.png', media: portraitMedia(375, 812, 3) }, // iPhone 13 mini / 12 mini / 11 Pro / XS / X
  { url: '/splash/splash-1242x2688.png', media: portraitMedia(414, 896, 3) }, // iPhone 11 Pro Max / XS Max
  { url: '/splash/splash-828x1792.png', media: portraitMedia(414, 896, 2) }, // iPhone 11 / XR
  { url: '/splash/splash-750x1334.png', media: portraitMedia(375, 667, 2) }, // iPhone SE / 8 / 7

  // iPad (Portrait & Landscape)
  { url: '/splash/splash-2064x2752.png', media: portraitMedia(1032, 1376, 2) }, // iPad Pro 13" M4
  { url: '/splash/splash-2752x2064.png', media: landscapeMedia(1032, 1376, 2) },
  { url: '/splash/splash-2048x2732.png', media: portraitMedia(1024, 1366, 2) }, // iPad Pro 12.9"
  { url: '/splash/splash-2732x2048.png', media: landscapeMedia(1024, 1366, 2) },
  { url: '/splash/splash-1668x2420.png', media: portraitMedia(834, 1210, 2) }, // iPad Pro 11" M4
  { url: '/splash/splash-2420x1668.png', media: landscapeMedia(834, 1210, 2) },
  { url: '/splash/splash-1668x2388.png', media: portraitMedia(834, 1194, 2) }, // iPad Pro 11" / Air 11"
  { url: '/splash/splash-2388x1668.png', media: landscapeMedia(834, 1194, 2) },
  { url: '/splash/splash-1640x2360.png', media: portraitMedia(820, 1180, 2) }, // iPad Air 10.9" / iPad 10th
  { url: '/splash/splash-2360x1640.png', media: landscapeMedia(820, 1180, 2) },
  { url: '/splash/splash-1620x2160.png', media: portraitMedia(810, 1080, 2) }, // iPad 10.2"
  { url: '/splash/splash-2160x1620.png', media: landscapeMedia(810, 1080, 2) },
  { url: '/splash/splash-1488x2266.png', media: portraitMedia(744, 1133, 2) }, // iPad mini 6th / 7th
  { url: '/splash/splash-2266x1488.png', media: landscapeMedia(744, 1133, 2) },
  { url: '/splash/splash-1536x2048.png', media: portraitMedia(768, 1024, 2) }, // iPad 9.7" / mini
  { url: '/splash/splash-2048x1536.png', media: landscapeMedia(768, 1024, 2) }
];
