/**
 * Which private S3 objects the public may read through /img-proxy/.
 *
 * Everything under these prefixes that looks like an image is readable by
 * anyone who knows or can guess its key, so add a prefix only when live
 * listings reference it and the owner has agreed. nginx/nginx.conf repeats this
 * list to decide what to send here; image-source.test.mjs keeps the two equal.
 */
export const BUCKET = "solarrisebackupbucket-530142863136";

/** The bucket's earlier name, still written in some listings. Read from BUCKET. */
export const FORMER_BUCKET = "solarrisebackupbucket";

export const ALLOWED_PREFIXES = [
  "mhn/catalog-images/inventory/",
  "mhn/catalog-images/catalog-product/",
  "mhn/catalog-images/pipeline-images/",
  "mhn/catalog-images/recovered-1c3a0f2a/",
  "mhn/image-drive/",
  "mhn/temp/",
  "catalog-images/healed/",
];

// ".jp" is how some stored ".jpg" keys were cut short.
const IMAGE_FILE = /\.(?:jpe?g|jp|png|webp)$/i;

const BUCKET_HOSTS = new Set([BUCKET, FORMER_BUCKET].map((name) => `${name}.s3.amazonaws.com`));

const reject = (message) => Object.assign(new Error(message), { statusCode: 400 });

/** The key in BUCKET for a proxy request URL; throws if it may not be served. */
export function imageKeyFromRequest(requestUrl) {
  const request = new URL(requestUrl, "http://private-image-proxy");
  const source = request.searchParams.get("url");
  if (!source) throw reject("Missing image URL");

  let url;
  try {
    url = new URL(source);
  } catch {
    throw reject("Invalid image URL");
  }

  if (
    url.protocol !== "https:" ||
    !BUCKET_HOSTS.has(url.hostname.toLowerCase()) ||
    (url.port && url.port !== "443") ||
    url.username ||
    url.password
  ) {
    throw reject("Image source is not allowed");
  }

  let key;
  try {
    key = decodeURIComponent(url.pathname.slice(1));
  } catch {
    throw reject("Invalid image path");
  }

  if (
    !ALLOWED_PREFIXES.some((prefix) => key.startsWith(prefix)) ||
    !IMAGE_FILE.test(key) ||
    key.includes("\\") ||
    key.includes("\0") ||
    key.split("/").some((segment) => segment === "..")
  ) {
    throw reject("Image path is not allowed");
  }

  return key;
}
