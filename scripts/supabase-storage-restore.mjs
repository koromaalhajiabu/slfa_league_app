import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

function safeSegment(value, label) {
  const segment = String(value ?? "");
  if (!segment || segment === "." || segment === ".." || /[\\/\0]/.test(segment)) {
    throw new Error("Unsafe " + label + " in backup manifest.");
  }
  return segment;
}

function safeKey(value) {
  const parts = String(value ?? "").split("/");
  if (!parts.length || parts.some((part) => !part || part === "." || part === ".." || /[\\\0]/.test(part))) {
    throw new Error("Unsafe object key in backup manifest.");
  }
  return parts;
}

function encodedKey(key) {
  return safeKey(key).map(encodeURIComponent).join("/");
}

function safeLocalPath(root, bucket, key) {
  const base = resolve(root);
  const destination = resolve(base, safeSegment(bucket, "bucket"), ...safeKey(key));
  if (!destination.startsWith(base + sep)) throw new Error("Manifest path escapes the backup directory.");
  return destination;
}

function headersFor(key) {
  return { apikey: key, Authorization: "Bearer " + key };
}

async function request(fetchImpl, url, init, label) {
  const response = await fetchImpl(url, init);
  if (!response.ok) {
    const message = (await response.text()).slice(0, 300);
    throw new Error(label + " failed with HTTP " + response.status + (message ? ": " + message : ""));
  }
  return response;
}

export async function runStorageRestore({
  supabaseUrl,
  serviceRoleKey,
  archiveDirectory,
  fetchImpl = fetch
}) {
  if (!supabaseUrl || !serviceRoleKey || !archiveDirectory) {
    throw new Error("SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and an archive directory are required.");
  }
  const apiBase = new URL(supabaseUrl);
  if (apiBase.protocol !== "https:") throw new Error("SUPABASE_URL must use HTTPS.");
  const base = apiBase.toString().replace(/\/+$/, "");
  const root = resolve(archiveDirectory);
  const manifest = JSON.parse(await readFile(resolve(root, "manifest.json"), "utf8"));
  if (manifest.format_version !== 1 || !Array.isArray(manifest.buckets) || !Array.isArray(manifest.objects)) {
    throw new Error("Unsupported or invalid Storage backup manifest.");
  }

  const headers = headersFor(serviceRoleKey);
  const existingBuckets = await (await request(
    fetchImpl,
    base + "/storage/v1/bucket",
    { method: "GET", headers },
    "List destination Storage buckets"
  )).json();
  if (!Array.isArray(existingBuckets)) throw new Error("Destination bucket listing returned an unexpected response.");
  const byId = new Map(existingBuckets.map((bucket) => [bucket.id, bucket]));

  for (const bucket of manifest.buckets) {
    const id = safeSegment(bucket.id, "bucket id");
    const existing = byId.get(id);
    if (existing) {
      if (Boolean(existing.public) !== Boolean(bucket.public)) {
        throw new Error("Destination bucket visibility differs for " + id + "; refusing to change exposure automatically.");
      }
      continue;
    }
    const created = await request(
      fetchImpl,
      base + "/storage/v1/bucket",
      {
        method: "POST",
        headers: { ...headers, "content-type": "application/json" },
        body: JSON.stringify({
          id,
          name: String(bucket.name ?? id),
          public: Boolean(bucket.public),
          file_size_limit: bucket.file_size_limit ?? null,
          allowed_mime_types: bucket.allowed_mime_types ?? null
        })
      },
      "Create destination bucket " + id
    );
    await created.text();
  }

  let restoredBytes = 0;
  for (const item of manifest.objects) {
    const bucket = safeSegment(item.bucket, "object bucket");
    const key = safeKey(item.key).join("/");
    const expectedLocalPath = bucket + "/" + key;
    if (item.local_path !== expectedLocalPath) throw new Error("Object manifest path does not match its bucket and key.");
    const source = safeLocalPath(root, bucket, key);
    const body = await readFile(source);
    if (body.byteLength !== item.size_bytes) throw new Error("Backup object size mismatch for " + bucket + "/" + key + ".");
    const digest = createHash("sha256").update(body).digest("hex");
    if (digest !== item.sha256) throw new Error("Backup object checksum mismatch for " + bucket + "/" + key + ".");

    const objectUrl = base + "/storage/v1/object/" + encodeURIComponent(bucket) + "/" + encodedKey(key);
    await request(
      fetchImpl,
      objectUrl,
      {
        method: "POST",
        headers: {
          ...headers,
          "content-type": item.content_type || "application/octet-stream",
          "x-upsert": "true"
        },
        body
      },
      "Restore Storage object " + bucket + "/" + key
    );

    const verifyResponse = await request(
      fetchImpl,
      base + "/storage/v1/object/authenticated/" + encodeURIComponent(bucket) + "/" + encodedKey(key),
      { method: "GET", headers },
      "Verify restored Storage object " + bucket + "/" + key
    );
    const restored = Buffer.from(await verifyResponse.arrayBuffer());
    if (createHash("sha256").update(restored).digest("hex") !== item.sha256) {
      throw new Error("Restored Storage object checksum mismatch for " + bucket + "/" + key + ".");
    }
    restoredBytes += restored.byteLength;
  }
  return { bucketCount: manifest.buckets.length, objectCount: manifest.objects.length, totalBytes: restoredBytes };
}

async function main() {
  const archiveDirectory = process.argv[2];
  const result = await runStorageRestore({
    supabaseUrl: process.env.SUPABASE_URL,
    serviceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY,
    archiveDirectory
  });
  process.stdout.write(
    "Storage restore verified: " + result.bucketCount + " buckets, " +
    result.objectCount + " objects, " + result.totalBytes + " bytes.\n"
  );
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    process.stderr.write("Storage restore failed: " + error.message + "\n");
    process.exitCode = 1;
  });
}
