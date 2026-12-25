import type { MetadataRoute } from "next";

/**
 * Lets a phone or computer install the storefront as an app. The app is the
 * same site in its own window: same account, cart and garage. It lives under
 * /buyer, so that is its scope.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/buyer/",
    name: "PartsBazar360",
    short_name: "PartsBazar360",
    description: "New and used car parts. Search by part number, name or vehicle.",
    start_url: "/buyer/",
    scope: "/buyer/",
    display: "standalone",
    background_color: "#faf9f6",
    theme_color: "#faf9f6",
    categories: ["shopping", "automotive"],
    icons: [
      { src: "/buyer/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/buyer/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/buyer/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Search parts", url: "/buyer/search/" },
      { name: "My garage", url: "/buyer/garage/" },
      { name: "Orders", url: "/buyer/account/purchases/" },
      { name: "Cart", url: "/buyer/cart/" },
    ],
  };
}
