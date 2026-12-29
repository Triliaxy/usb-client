import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { PortableVault } from "../upstream/apps/desktop/src/app/PortableVault.ts";

const phrase = "phrase de test ● artificielle";
function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "T3 clé USB ! "));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const data = path.join(root, "Data");
  fs.mkdirSync(path.join(data, "userdata"), { recursive: true });
  const vault = new PortableVault(data);
  assert.equal(vault.mode(), "create");
  return vault;
}

test("actual desktop vault rejects a short phrase and a duplicate creation", (t) => {
  const v = fixture(t);
  assert.throws(() => v.create("court"));
  assert.equal(fs.existsSync(v.file), false);
  v.create(phrase);
  const bytes = fs.readFileSync(v.file);
  assert.equal(bytes.includes(phrase), false);
  assert.throws(() => new PortableVault(v.data).create("different"));
  assert.deepEqual(fs.readFileSync(v.file), bytes);
});

test("wrong passphrase and key erasure leave the original usable", (t) => {
  const v = fixture(t);
  v.create(phrase);
  const ciphertext = v.encryptString("synthétique");
  const original = fs.readFileSync(v.file);
  assert.equal(v.unlock("incorrect"), false);
  assert.equal(v.isUnlocked, false);
  assert.throws(() => v.decryptString(ciphertext));
  assert.deepEqual(fs.readFileSync(v.file), original);
  assert.equal(v.unlock(phrase), true);
  assert.equal(v.decryptString(ciphertext), "synthétique");
  v.lock();
  assert.throws(() => v.encryptString(""));
});

test("separate salts, fresh nonces, exact wire format and authenticated records", (t) => {
  const a = fixture(t),
    b = fixture(t);
  a.create(phrase);
  b.create(phrase);
  assert.notEqual(
    JSON.parse(fs.readFileSync(a.file)).salt,
    JSON.parse(fs.readFileSync(b.file)).salt,
  );
  for (const secret of ["", "exemple À 你好", "x".repeat(131072)]) {
    const first = a.encryptString(secret),
      second = a.encryptString(secret);
    assert.equal(first.length, 29 + Buffer.byteLength(secret));
    assert.equal(first[0], 1);
    assert.notDeepEqual(first.subarray(1, 13), second.subarray(1, 13));
    assert.equal(a.decryptString(first), secret);
    assert.throws(() => b.decryptString(first));
    for (const offset of [0, 1, 13, first.length - 1]) {
      const tampered = Buffer.from(first);
      tampered[offset] ^= 1;
      assert.throws(() => a.decryptString(tampered));
    }
  }
});

test("malformed file, unbounded KDF and damaged verifier cannot replace the vault", (t) => {
  const v = fixture(t);
  v.create(phrase);
  const valid = JSON.parse(fs.readFileSync(v.file));
  for (const corrupt of [
    "{",
    "null",
    JSON.stringify({ ...valid, kdf: { ...valid.kdf, N: 2 ** 29 } }),
    JSON.stringify({ ...valid, verifier: { ...valid.verifier, tag: "AA==" } }),
  ]) {
    fs.writeFileSync(v.file, corrupt);
    assert.throws(() => v.unlock(phrase));
    assert.equal(v.isUnlocked, false);
    assert.throws(() => v.create(phrase));
    assert.equal(fs.readFileSync(v.file, "utf8"), corrupt);
  }
  fs.writeFileSync(
    v.file,
    JSON.stringify({
      ...valid,
      verifier: { ...valid.verifier, tag: Buffer.alloc(16).toString("base64") },
    }),
  );
  assert.equal(v.unlock(phrase), false);
});

test("Clerk TokenStorage survives a move, rotation and cold sign-out", async (t) => {
  const v = fixture(t);
  v.create(phrase);
  const store = v.tokenStorage();
  await store.setItem("client.synthetic", "fake-token-A");
  await store.setItem("client.synthetic", "fake-token-B");
  await store.setItem("__proto__", "synthetic");
  const saved = fs.readFileSync(v.tokenFile, "utf8");
  for (const text of ["fake-token", "client.synthetic", phrase]) assert.ok(!saved.includes(text));
  v.lock();
  assert.throws(() => store.getItem("client.synthetic"));
  const relocated = path.join(path.dirname(v.data), "déplacé");
  fs.renameSync(v.data, relocated);
  const next = new PortableVault(relocated);
  assert.equal(next.unlock(phrase), true);
  assert.equal(await next.tokenStorage().getItem("client.synthetic"), "fake-token-B");
  await next.tokenStorage().removeItem("client.synthetic");
  next.lock();
  const after = new PortableVault(relocated);
  after.unlock(phrase);
  assert.equal(await after.tokenStorage().getItem("client.synthetic"), null);
  assert.equal(await after.tokenStorage().getItem("__proto__"), "synthetic");
});

test("interrupted credential replacement leaves the last committed version", async (t) => {
  const v = fixture(t);
  v.create(phrase);
  const store = v.tokenStorage();
  await store.setItem("id", "original");
  const saved = fs.readFileSync(v.tokenFile);
  fs.writeFileSync(v.tokenFile + ".aborted.tmp", "incomplete");
  const after = new PortableVault(v.data);
  after.unlock(phrase);
  assert.equal(await after.tokenStorage().getItem("id"), "original");
  assert.deepEqual(fs.readFileSync(v.tokenFile), saved);
  fs.writeFileSync(v.tokenFile, "corrupt");
  assert.throws(() => store.setItem("id", "new"));
  assert.equal(fs.readFileSync(v.tokenFile, "utf8"), "corrupt");
});

test(
  "read-only credential file rejects renewal without losing the previous token",
  { skip: process.platform !== "win32" },
  async (t) => {
    const v = fixture(t);
    v.create(phrase);
    const store = v.tokenStorage();
    await store.setItem("id", "original");
    fs.chmodSync(v.tokenFile, 0o444);
    try {
      assert.throws(() => store.setItem("id", "changed"));
      assert.throws(() => store.removeItem("id"));
      assert.equal(await store.getItem("id"), "original");
    } finally {
      fs.chmodSync(v.tokenFile, 0o600);
    }
  },
);

test("missing vault, legacy nested profile and interrupted first creation all fail closed", (t) => {
  for (const scenario of ["missing", "legacy", "tmp"]) {
    const v = fixture(t);
    if (scenario === "missing") {
      v.create(phrase);
      v.lock();
      fs.unlinkSync(v.file);
    }
    if (scenario === "legacy") fs.mkdirSync(path.join(v.state, "userdata"));
    if (scenario === "tmp") fs.writeFileSync(v.file + ".partial.tmp", "partial");
    assert.throws(() => v.mode());
    assert.throws(() => v.create(phrase));
    assert.equal(fs.existsSync(v.file), false);
  }
});
