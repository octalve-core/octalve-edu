import { drawAppIcon, type AppIcon } from "@/lib/pwa/app-icon";

// The two pictures the web manifest (src/app/manifest.ts) names besides `/icon`. Public, like every icon: a browser asks for them before anyone has signed in.
const ICONS: Record<string, AppIcon> = {
  // The tile of `/icon`, at 192 px.
  "icon-192.png": { size: 192, cap: 105, radius: 36 },
  // For a launcher, which cuts its own shape out of the picture: the colour reaches every edge, and the cap is inside the circle every launcher keeps, 80 % of the side across. That circle is
  // 205 px from the centre to its edge, and the corners of the cap's box are 198 px from the centre.
  "icon-512-maskable.png": { size: 512, cap: 280, radius: 0 },
};

// Both are drawn once, when the app is built, as `/icon` is. No other name exists: it is a 404 that draws nothing and stores nothing.
export const dynamicParams = false;

export function generateStaticParams() {
  return Object.keys(ICONS).map((file) => ({ file }));
}

export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  return drawAppIcon(ICONS[(await params).file]);
}
