import { randomUUID } from "node:crypto";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";

// Recipe images live in a private S3 bucket (the `recipe_images` integration sets
// BUCKET_NAME and BUCKET_REGION) and are served to the signed-in owner by /api/images.

export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const PREFIX = "images/";
const OWNER_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;
const KEY_PATTERN = /^[0-9a-f-]{36}\.(jpg|png|gif|webp|avif|heic)$/;

const MIME: Record<string, string> = {
  jpg: "image/jpeg",
  png: "image/png",
  gif: "image/gif",
  webp: "image/webp",
  avif: "image/avif",
  heic: "image/heic",
};

let s3: S3Client | undefined;
function client() {
  s3 ??= new S3Client({ region: process.env.BUCKET_REGION });
  return s3;
}

/** Works out the image type from its first bytes, so nothing but real images is stored. */
export function sniffImage(bytes: Uint8Array): string | null {
  const b = bytes;
  if (b.length < 12) return null;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpg";
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "png";
  if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38) return "gif";
  const ascii = (from: number, to: number) => String.fromCharCode(...b.slice(from, to));
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "webp";
  if (ascii(4, 8) === "ftyp") {
    const brand = ascii(8, 12);
    if (brand === "avif" || brand === "avis") return "avif";
    if (["heic", "heix", "hevc", "mif1", "msf1"].includes(brand)) return "heic";
  }
  return null;
}

/** Stores image bytes under the owner's folder and returns the key to keep in recipes.image_keys. */
export async function storeImage(ownerId: string, bytes: Uint8Array): Promise<string> {
  if (!OWNER_PATTERN.test(ownerId)) throw new Error("unexpected owner id");
  if (bytes.byteLength > MAX_IMAGE_BYTES) throw new Error("image is larger than 8 MB");
  const ext = sniffImage(bytes);
  if (!ext) throw new Error("not a JPEG, PNG, GIF, WebP, AVIF or HEIC image");
  const key = `${randomUUID()}.${ext}`;
  await client().send(
    new PutObjectCommand({
      Bucket: process.env.BUCKET_NAME,
      Key: `${PREFIX}${ownerId}/${key}`,
      Body: bytes,
      ContentType: MIME[ext],
    }),
  );
  return key;
}

/** Reads one of the owner's images; another account's key is simply not found. */
export async function readImage(ownerId: string, key: string) {
  if (!OWNER_PATTERN.test(ownerId) || !KEY_PATTERN.test(key)) return null;
  const out = await client().send(
    new GetObjectCommand({ Bucket: process.env.BUCKET_NAME, Key: `${PREFIX}${ownerId}/${key}` }),
  );
  return { body: out.Body!, contentType: MIME[key.split(".").pop()!] };
}

function isPrivateAddress(ip: string): boolean {
  if (isIP(ip) === 4) {
    const [a, b] = ip.split(".").map(Number);
    return (
      a === 0 || a === 10 || a === 127 || a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 198 && (b === 18 || b === 19))
    );
  }
  const v6 = ip.toLowerCase();
  if (v6.startsWith("::ffff:")) return isPrivateAddress(v6.slice(7));
  return v6 === "::" || v6 === "::1" || v6.startsWith("fc") || v6.startsWith("fd") || v6.startsWith("fe8") ||
    v6.startsWith("fe9") || v6.startsWith("fea") || v6.startsWith("feb");
}

/** Only public https hosts: keeps the server from being pointed at internal addresses. */
async function assertPublicHttpsUrl(raw: string): Promise<URL> {
  const url = new URL(raw);
  if (url.protocol !== "https:") throw new Error("image URL must use https");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (isIP(host) || host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) {
    throw new Error("image URL must use a public hostname");
  }
  const addresses = await lookup(host, { all: true });
  if (addresses.length === 0 || addresses.some((a) => isPrivateAddress(a.address))) {
    throw new Error("image URL resolves to a private address");
  }
  return url;
}

/** Downloads an image from a public https URL (following up to 3 redirects, each re-checked). */
export async function downloadImage(raw: string): Promise<Uint8Array> {
  let url = await assertPublicHttpsUrl(raw);
  for (let hop = 0; hop < 4; hop++) {
    const res = await fetch(url, {
      redirect: "manual",
      signal: AbortSignal.timeout(15_000),
      headers: { accept: "image/*", "user-agent": "Mozilla/5.0 (compatible; RecipeBox/1.0)" },
    });
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      url = await assertPublicHttpsUrl(new URL(res.headers.get("location")!, url).toString());
      continue;
    }
    if (!res.ok) throw new Error(`image download failed with HTTP ${res.status}`);
    const length = Number(res.headers.get("content-length") ?? 0);
    if (length > MAX_IMAGE_BYTES) throw new Error("image is larger than 8 MB");
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (bytes.byteLength > MAX_IMAGE_BYTES) throw new Error("image is larger than 8 MB");
    return bytes;
  }
  throw new Error("too many redirects");
}
