import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const PAGE_SIZE = 1000;
const MAX_DEPTH = 25;
const DEFAULT_MAX_OBJECTS = 20000;
const DEFAULT_MAX_FILE_BYTES = 256 * 1024 * 1024;
const DEFAULT_MAX_TOTAL_BYTES = 8 * 1024 * 1024 * 1024;

function safeSegment(value, label) {
  const segment = String(value ?? "");
  if (!segment || segment === "." || segment === ".." || /[\\/\0]/.test(segment)) {
    throw new Error("Unsafe " + label + " returned by Storage API.");
  }
  return segment;
}

function safeKey(value) {
  const parts = String(value ?? "").split("/");
  if (!parts.length || parts.some((part) => !part || part === "." || part === ".." || /[\\\0]/.test(part))) {
    throw new Error("Unsafe object key returned by Storage API.");
  }
  return parts;
}

function safeDestination(root, bucket, key) {
  const destinationRoot = resolve(root);
  const destination = resolve(destinationRoot, safeSegment(bucket, "bucket name"), ...safeKey(key));
  if (!destination.startsWith(destinationRoot + sep)) {
    throw new Error("Storage object path escapes the backup directory.");
  }
  return destination;
}

function encodedKey(key) {
  return safeKey(key).map(encodeURIComponent).join("/");
}

function sleep(milliseconds) {
  return new Promise((resolvePromise) => setTimeout(resolvePromise, milliseconds));
}

async function request(fetchImpl, url, init, label, retryDelayMs) {
  let lastError;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    try {
      const response = await fetchImpl(url, init);
      if (response.ok) return response;
      const message = (await response.text()).slice(0, 300);
      const error = new Error(label + " failed with HTTP " + response.status + (message ? ": " + message : ""));
      if (![408, 429, 500, 502, 503, 504].includes(response.status) || attempt === 3) throw error;
      lastError = error;
    } catch (error) {
      if (attempt === 3 || !/fetch failed|network|timeout|temporar/i.test(String(error))) throw error;
      lastError = error;
    }
    await sleep(retryDelayMs * (attempt + 1));
  }
  throw lastError ?? new Error(label + " failed.");
}

function headersFor(key) {
  return { apikey: key, Authorization: "Bearer " + key };
}

async function jsonRequest(fetchImpl, url, init, label, retryDelayMs) {
  const response = await request(fetchImpl, url, init, label, retryDelayMs);
  return response.json();
}

export async function runStorageBackup({
  supabaseUrl,
  serviceRoleKey,
  outputDirectory,
  fetchImpl = fetch,
  retryDelayMs = 500,
  maxObjects = DEFAULT_MAX_OBJECTS,
  maxFileBytes = DEFAULT_MAX_FILE_BYTES,
  maxTotalBytes = DEFAULT_MAX_TOTAL_BYTES
}) {
  if (!supabaseUrl || !serviceRoleKey || !outputDirectory) {
    throw new Error("SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and an output directory are required.");
  }
  const apiBase = new URL(supabaseUrl);
  if (apiBase.protocol !== "https:") throw new Error("SUPABASE_URL must use HTTPS.");
  const base = apiBase.toString().replace(/\/+$/, "");
  const root = resolve(outputDirectory);
  await mkdir(root, { recursive: true, mode: 0o700 });

  const headers = headersFor(serviceRoleKey);
  const buckets = await jsonRequest(
    fetchImpl,
    base + "/storage/v1/bucket",
    { method: "GET", headers },
    "List Storage buckets",
    retryDelayMs
  );
  if (!Array.isArray(buckets)) throw new Error("Storage bucket listing returned an unexpected response.");

  const bucketManifest = buckets.map((bucket) => ({
    id: safeSegment(bucket.id, "bucket id"),
    name: String(bucket.name ?? bucket.id),
    public: Boolean(bucket.public),
    file_size_limit: bucket.file_size_limit ?? null,
    allowed_mime_types: bucket.allowed_mime_types ?? null
  })).sort((a, b) => a.id.localeCompare(b.id));

  const queuedObjects = [];
  const visitedPrefixes = new Set();

  async function listPrefix(bucketId, prefix, depth) {
    if (depth > MAX_DEPTH) throw new Error("Storage folder depth exceeds the safety limit.");
    const prefixKey = bucketId + "\0" + prefix;
    if (visitedPrefixes.has(prefixKey)) return;
    visitedPrefixes.add(prefixKey);

    let offset = 0;
    while (true) {
      const page = await jsonRequest(
        fetchImpl,
        base + "/storage/v1/object/list/" + encodeURIComponent(bucketId),
        {
          method: "POST",
          headers: { ...headers, "content-type": "application/json" },
          body: JSON.stringify({
            prefix,
            limit: PAGE_SIZE,
            offset,
            sortBy: { column: "name", order: "asc" }
          })
        },
        "List objects in bucket " + bucketId,
        retryDelayMs
      );
      if (!Array.isArray(page)) throw new Error("Storage object listing returned an unexpected response.");
      for (const item of page) {
        const nameParts = safeKey(item.name);
        const key = [prefix, ...nameParts].filter(Boolean).join("/");
        const isDirectory = item.id == null && item.metadata == null;
        if (isDirectory) {
          await listPrefix(bucketId, key, depth + 1);
        } else {
          queuedObjects.push({ bucket: bucketId, key, metadata: item.metadata ?? {} });
          if (queuedObjects.length > maxObjects) throw new Error("Storage backup exceeds the configured object-count safety limit.");
        }
      }
      offset += page.length;
      if (page.length < PAGE_SIZE) break;
    }
  }

  for (const bucket of bucketManifest) await listPrefix(bucket.id, "", 0);

  const manifestObjects = [];
  let totalBytes = 0;
  for (const item of queuedObjects) {
    const destination = safeDestination(root, item.bucket, item.key);
    const objectUrl = base + "/storage/v1/object/authenticated/" +
      encodeURIComponent(item.bucket) + "/" + encodedKey(item.key);
    const response = await request(
      fetchImpl,
      objectUrl,
      { method: "GET", headers },
      "Download Storage object " + item.bucket + "/" + item.key,
      retryDelayMs
    );
    const body = Buffer.from(await response.arrayBuffer());
    if (body.byteLength > maxFileBytes) throw new Error("Storage object exceeds the configured per-file size limit: " + item.bucket + "/" + item.key);
    totalBytes += body.byteLength;
    if (totalBytes > maxTotalBytes) throw new Error("Storage backup exceeds the configured total-size safety limit.");
    await mkdir(resolve(destination, ".."), { recursive: true, mode: 0o700 });
    await writeFile(destination, body, { mode: 0o600, flag: "wx" });
    manifestObjects.push({
      bucket: item.bucket,
      key: item.key,
      local_path: item.bucket + "/" + item.key,
      size_bytes: body.byteLength,
      sha256: createHash("sha256").update(body).digest("hex"),
      content_type: item.metadata.mimetype ?? item.metadata.contentType ?? "application/octet-stream"
    });
  }

  const manifest = {
    format_version: 1,
    created_at_utc: new Date().toISOString(),
    source_project_url: base,
    buckets: bucketManifest,
    objects: manifestObjects.sort((a, b) =>
      (a.bucket + "/" + a.key).localeCompare(b.bucket + "/" + b.key)
    ),
    object_count: manifestObjects.length,
    total_bytes: totalBytes
  };
  await writeFile(resolve(root, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n", { mode: 0o600 });
  return { bucketCount: bucketManifest.length, objectCount: manifestObjects.length, totalBytes };
}

async function main() {
  const outputDirectory = process.argv[2] || process.env.STORAGE_BACKUP_DIR;
  const result = await runStorageBackup({
    supabaseUrl: process.env.SUPABASE_URL,
    serviceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY,
    outputDirectory
  });
  process.stdout.write(
    "Storage backup inventory complete: " + result.bucketCount + " buckets, " +
    result.objectCount + " objects, " + result.totalBytes + " bytes.\n"
  );
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    process.stderr.write("Storage backup failed: " + error.message + "\n");
    process.exitCode = 1;
  });
}
