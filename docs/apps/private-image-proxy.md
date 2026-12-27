# private-image-proxy

**Last reviewed:** 2026-12-27

Small internal Node service that reads buyer-facing listing photos from the
private S3 bucket `solarrisebackupbucket-530142863136`. Nginx sends it only
image requests for that bucket host, or the bucket's former name
`solarrisebackupbucket`, under these folders:

- `mhn/catalog-images/inventory/`
- `mhn/catalog-images/catalog-product/`
- `mhn/catalog-images/pipeline-images/`
- `mhn/catalog-images/recovered-1c3a0f2a/`
- `mhn/image-drive/`
- `catalog-images/healed/`

Everything under those folders with an image extension (jpg, jpeg, png,
webp) is readable by anyone who knows or can guess the key, whether or not a
listing uses it. The service cannot list the folders. Both names are read from
the current bucket under the same key.

`mhn/temp/` is left out on purpose: on 2026-12-27 no file a listing referenced
there still existed, and the folder held about 150,000 others.

The list lives in `image-source.mjs` and is repeated in the `/img-proxy/` rule of
`nginx/nginx.conf`; `npm test` in this workspace fails if the two differ. Add a
folder only when live listings reference it and the owner has agreed. The
service validates the bucket and path again, streams image objects, and rejects
other hosts, keys, methods, non-image objects, and oversized files.

The service is defined in `docker-compose.private-images.yml`, has no published
host port, and receives `/home/ubuntu/.aws/credentials` as a read-only mount.
The app server's default AWS profile must be able to call `s3:GetObject` for
the allowed image folders. Keep credentials out of the repository and browser;
the bucket's public-access block remains enabled. Nginx caches successful
responses to reduce repeated S3 reads.

Production updates use `update.sh`, which composes the base stack with the
private-image overlay and verifies that the credential file is readable before
rebuilding. Other external image hosts continue through the existing Nginx
proxy path.

## What `/img-proxy/` will fetch

Only GET and HEAD, only public host names (no service names or IP numbers), and
only ports 80 and 443. Visitor cookies are not forwarded, and responses are
sandboxed. This closes access to internal services; it does not check where a
public name resolves to.
