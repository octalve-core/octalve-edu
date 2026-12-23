import type { MetadataRoute } from "next";
import { brand } from "@/lib/brand";

export default function manifest(): MetadataRoute.Manifest {
  return {
    // The app's name for the browser. It never changes, so moving the start page later does not make a second app.
    id: "/",
    name: `${brand.name} Management Platform`,
    short_name: "Octalve",
    description: brand.description,
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#0f172a",
    orientation: "any",
    categories: ["education", "finance", "productivity"],
    // Chrome asks for an icon of 192 px and one of 512 before it offers to install the app. The "maskable" one is drawn for the shape a launcher cuts out of it (src/app/pwa-icons/[file]/route.tsx).
    // Every size is the real size of the picture. The home screen of an iPhone takes `/apple-icon` from the page's head, not from here.
    icons: [
      {
        src: "/pwa-icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icon",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/pwa-icons/icon-512-maskable.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
    // One file for everyone, read before anyone has signed in, so a shortcut names no school: `/dashboard` knows the person's schools and sends the request on (`shortcutHref` in
    // src/components/shell/nav.ts). What is asked for here has to be something that function knows.
    shortcuts: [
      {
        name: "Record Payment",
        short_name: "Payment",
        description: "Quickly record an offline student payment",
        url: "/dashboard?tool=payment-recorder",
      },
      {
        name: "School Calculator",
        short_name: "Calculator",
        description: "Tuition discount and term fee calculations",
        url: "/dashboard?tool=calculator",
      },
      {
        name: "Take Attendance",
        short_name: "Attendance",
        description: "Mark class roll-call attendance",
        url: "/dashboard?action=attendance",
      },
      {
        name: "Broadcast Alert",
        short_name: "Broadcast",
        description: "Send urgent SMS or notice",
        url: "/dashboard?tool=broadcast",
      },
      {
        name: "Payment Link & QR",
        short_name: "Pay Link",
        description: "Generate instant Paystack checkout link or QR code",
        url: "/dashboard?tool=payment-link",
      },
    ],
  };
}
