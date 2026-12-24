import { ImageResponse } from "next/og";

// The app's picture: the white graduation cap on dark slate. One drawing for every place that shows it: the browser tab (src/app/icon.tsx), an iPhone's home screen (src/app/apple-icon.tsx) and
// the launcher (src/app/pwa-icons/[file]/route.tsx). It is drawn into a PNG by next/og, never rendered in a page.

export type AppIcon = {
  /// The side of the square picture, in pixels.
  size: number;
  /// The side of the box the cap is drawn in, in the middle of the picture.
  cap: number;
  /// How far the corners are rounded (transparent outside them); 0 carries the colour to every edge.
  radius: number;
};

export function drawAppIcon({ size, cap, radius }: AppIcon): ImageResponse {
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "#0f172a",
        borderRadius: `${radius}px`,
      }}
    >
      <svg
        width={cap}
        height={cap}
        viewBox="0 0 24 24"
        fill="none"
        stroke="#ffffff"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M21.42 10.922a1 1 0 0 0-.019-.838L12.83 2.18a2 2 0 0 0-1.66 0L2.6 10.08a1 1 0 0 0 0 1.832l8.57 7.908a2 2 0 0 0 1.66 0l8.57-7.908a1 1 0 0 0 .02-.99Z" />
        <path d="M22 10v6" />
        <path d="M6 12.5V16a6 3 0 0 0 12 0v-3.5" />
      </svg>
    </div>,
    { width: size, height: size },
  );
}
