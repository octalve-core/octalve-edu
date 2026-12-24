import { drawAppIcon } from "@/lib/pwa/app-icon";

export const size = {
  width: 512,
  height: 512,
};
export const contentType = "image/png";

export default function Icon() {
  return drawAppIcon({ size: size.width, cap: 280, radius: 96 });
}
