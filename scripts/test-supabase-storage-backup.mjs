import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createHash } from "node:crypto";
import { runStorageBackup } from "./supabase-storage-backup.mjs";
import { runStorageRestore } from "./supabase-storage-restore.mjs";

const fileContents = Buffer.from("synthetic clinical evidence placeholder");
const fileDigest = createHash("sha256").update(fileContents).digest("hex");

function jsonResponse(value, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "content-type": "application/json" }
  });
}

test("backs up nested Storage objects and records a verifiable manifest", async () => {
  const directory = await mkdtemp(join(tmpdir(), "slfa-storage-backup-"));
  const calls = [];
  const fetchImpl = async (input, init = {}) => {
    const url = new URL(input);
    calls.push({ url: url.pathname, method: init.method || "GET" });
    if (url.pathname === "/storage/v1/bucket" && (init.method || "GET") === "GET") {
      return jsonResponse([
        { id: "nt-confidential-documents", name: "nt-confidential-documents", public: false, file_size_limit: 10485760, allowed_mime_types: ["application/pdf"] },
        { id: "finance-private-documents", name: "finance-private-documents", public: false, file_size_limit: 15728640, allowed_mime_types: null }
      ]);
    }
    if (url.pathname === "/storage/v1/object/list/nt-confidential-documents") {
      const body = JSON.parse(init.body);
      if (body.prefix === "") return jsonResponse([{ name: "medical", id: null, metadata: null }]);
      if (body.prefix === "medical") return jsonResponse([{ name: "clearance.pdf", id: "object-1", metadata: { mimetype: "application/pdf" } }]);
    }
    if (url.pathname === "/storage/v1/object/list/finance-private-documents") return jsonResponse([]);
    if (url.pathname === "/storage/v1/object/authenticated/nt-confidential-documents/medical/clearance.pdf") {
      return new Response(fileContents, { status: 200 });
    }
    throw new Error("Unexpected mock request: " + init.method + " " + url.pathname);
  };

  try {
    const result = await runStorageBackup({
      supabaseUrl: "https://demo-project.supabase.co",
      serviceRoleKey: "test-service-role-key",
      outputDirectory: directory,
      fetchImpl,
      retryDelayMs: 0
    });
    assert.deepEqual(result, { bucketCount: 2, objectCount: 1, totalBytes: fileContents.byteLength });
    const manifest = JSON.parse(await readFile(resolve(directory, "manifest.json"), "utf8"));
    assert.equal(manifest.objects[0].key, "medical/clearance.pdf");
    assert.equal(manifest.objects[0].sha256, fileDigest);
    assert.equal(manifest.buckets.every((bucket) => bucket.public === false), true);
    assert.equal(calls.some((call) => call.url.includes("clearance.pdf")), true);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("rejects traversal-like object names from the Storage API", async () => {
  const directory = await mkdtemp(join(tmpdir(), "slfa-storage-path-test-"));
  const fetchImpl = async (input, init = {}) => {
    const url = new URL(input);
    if (url.pathname === "/storage/v1/bucket") return jsonResponse([{ id: "private-bucket", public: false }]);
    if (url.pathname === "/storage/v1/object/list/private-bucket") {
      return jsonResponse([{ name: "../outside.txt", id: "object-2", metadata: { mimetype: "text/plain" } }]);
    }
    throw new Error("Unexpected mock request: " + url.pathname);
  };
  try {
    await assert.rejects(
      runStorageBackup({
        supabaseUrl: "https://demo-project.supabase.co",
        serviceRoleKey: "test-service-role-key",
        outputDirectory: directory,
        fetchImpl,
        retryDelayMs: 0
      }),
      /Unsafe object key/
    );
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("restores a Storage archive and verifies downloaded checksums", async () => {
  const directory = await mkdtemp(join(tmpdir(), "slfa-storage-restore-"));
  const calls = [];
  const fetchImpl = async (input, init = {}) => {
    const url = new URL(input);
    calls.push({ path: url.pathname, method: init.method || "GET" });
    if (url.pathname === "/storage/v1/bucket" && (init.method || "GET") === "GET") return jsonResponse([]);
    if (url.pathname === "/storage/v1/bucket" && init.method === "POST") return jsonResponse({ name: "nt-confidential-documents" });
    if (url.pathname === "/storage/v1/object/nt-confidential-documents/medical/clearance.pdf" && init.method === "POST") {
      assert.equal(init.headers["x-upsert"], "true");
      assert.equal(Buffer.from(init.body).toString(), fileContents.toString());
      return jsonResponse({ Key: "medical/clearance.pdf" });
    }
    if (url.pathname === "/storage/v1/object/authenticated/nt-confidential-documents/medical/clearance.pdf") {
      return new Response(fileContents, { status: 200 });
    }
    throw new Error("Unexpected mock request: " + init.method + " " + url.pathname);
  };

  try {
    const storageRoot = join(directory, "storage");
    const bucketDirectory = join(storageRoot, "nt-confidential-documents", "medical");
    const fs = await import("node:fs/promises");
    await fs.mkdir(bucketDirectory, { recursive: true });
    await fs.writeFile(join(bucketDirectory, "clearance.pdf"), fileContents);
    const manifest = {
      format_version: 1,
      buckets: [{ id: "nt-confidential-documents", name: "nt-confidential-documents", public: false, file_size_limit: 10485760, allowed_mime_types: ["application/pdf"] }],
      objects: [{
        bucket: "nt-confidential-documents",
        key: "medical/clearance.pdf",
        local_path: "nt-confidential-documents/medical/clearance.pdf",
        size_bytes: fileContents.byteLength,
        sha256: fileDigest,
        content_type: "application/pdf"
      }]
    };
    await fs.writeFile(join(storageRoot, "manifest.json"), JSON.stringify(manifest));
    const result = await runStorageRestore({
      supabaseUrl: "https://target-project.supabase.co",
      serviceRoleKey: "test-service-role-key",
      archiveDirectory: storageRoot,
      fetchImpl
    });
    assert.deepEqual(result, { bucketCount: 1, objectCount: 1, totalBytes: fileContents.byteLength });
    assert.equal(calls.some((call) => call.path === "/storage/v1/bucket" && call.method === "POST"), true);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
