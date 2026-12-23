import { drawAppIcon } from "@/lib/pwa/app-icon";

export const size = {
  width: 180,
  height: 180,
};
export const contentType = "image/png";

export default function AppleIcon() {
  return drawAppIcon({ size: size.width, cap: 100, radius: 40 });
}
