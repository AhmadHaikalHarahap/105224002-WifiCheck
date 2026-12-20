/**
 * tests/key-manager.test.ts
 *
 * Pengujian unit untuk manajemen kunci AES-256-GCM (lib/key-manager.ts,
 * integrasi lib/crypto.ts, dan scripts/rotate-keys.ts).
 * Seluruh kunci yang digunakan adalah SINTETIS khusus pengujian.
 */

import { afterEach, describe, expect, it } from "vitest";
import { decryptData, encryptData, type EncryptedPayload } from "../lib/crypto";
import {
  LEGACY_DEFAULT_KEY_ID,
  generateEncryptionKey,
  getActiveEncryptionKey,
  getDecryptionKey,
  listRegisteredKeys,
} from "../lib/key-manager";
import {
  rotateEncryptedPayload,
  runKeyRotation,
  type RotationDbClient,
} from "../scripts/rotate-keys";

describe("lib/key-manager & AES-256-GCM key lifecycle", () => {
  const originalEncryptionKey = process.env.ENCRYPTION_KEY;
  const originalEncryptionKeys = process.env.ENCRYPTION_KEYS;
  const originalActiveKeyId = process.env.ENCRYPTION_ACTIVE_KEY_ID;

  afterEach(() => {
    if (originalEncryptionKey === undefined) delete process.env.ENCRYPTION_KEY;
    else process.env.ENCRYPTION_KEY = originalEncryptionKey;

    if (originalEncryptionKeys === undefined) delete process.env.ENCRYPTION_KEYS;
    else process.env.ENCRYPTION_KEYS = originalEncryptionKeys;

    if (originalActiveKeyId === undefined)
      delete process.env.ENCRYPTION_ACTIVE_KEY_ID;
    else process.env.ENCRYPTION_ACTIVE_KEY_ID = originalActiveKeyId;
  });

  // ── 1. Generate key berhasil ─────────────────────────────────────────────────
  it("1. membangkitkan kunci AES-256 acak 32 byte (64 hex)", () => {
    const k1 = generateEncryptionKey("k-2026-v1");
    const k2 = generateEncryptionKey("k-2026-v2");

    expect(k1.keyId).toBe("k-2026-v1");
    expect(k1.status).toBe("active");
    expect(k1.keyHex).toMatch(/^[0-9a-f]{64}$/);
    expect(k2.keyHex).toMatch(/^[0-9a-f]{64}$/);
    expect(k1.keyHex).not.toBe(k2.keyHex);
  });

  // ── 2. Enkripsi & dekripsi menggunakan active key ────────────────────────────
  it("2. mengenkripsi dan mendekripsi menggunakan kunci aktif dan menyertakan keyId", () => {
    const keyV1 = generateEncryptionKey("k-v1", "active");
    delete process.env.ENCRYPTION_KEY;
    process.env.ENCRYPTION_KEYS = JSON.stringify({
      [keyV1.keyId]: { key: keyV1.keyHex, status: "active" },
    });
    process.env.ENCRYPTION_ACTIVE_KEY_ID = keyV1.keyId;

    const aad = "wificheck:assessment:v1:id-1:ssid";
    const plaintext = "Lab-WiFi-Sintetis";

    const payload = encryptData(plaintext, aad);
    expect(payload.version).toBe(1);
    expect(payload.keyId).toBe("k-v1");
    expect(payload.nonce).toHaveLength(24); // 12 byte
    expect(payload.authTag).toHaveLength(32); // 16 byte

    const decrypted = decryptData(payload, aad);
    expect(decrypted).toBe(plaintext);
  });

  // ── 3. Kompatibilitas payload legacy tanpa keyId ─────────────────────────────
  it("3. tetap dapat mendekripsi payload lama tanpa keyId menggunakan ENCRYPTION_KEY legacy", () => {
    const legacyKey = generateEncryptionKey(LEGACY_DEFAULT_KEY_ID, "active");
    const newKey = generateEncryptionKey("k-v2", "active");

    // Enkripsi awal dengan format lama (hanya ENCRYPTION_KEY)
    delete process.env.ENCRYPTION_KEYS;
    delete process.env.ENCRYPTION_ACTIVE_KEY_ID;
    process.env.ENCRYPTION_KEY = legacyKey.keyHex;

    const aad = "wificheck:assessment:v1:legacy-1:notes";
    const plaintext = "Catatan lama v0.2";
    const freshPayload = encryptData(plaintext, aad);

    // Simulasikan payload DB lama yang tidak memiliki properti keyId
    const legacyPayload: EncryptedPayload = {
      ciphertext: freshPayload.ciphertext,
      nonce: freshPayload.nonce,
      authTag: freshPayload.authTag,
      version: freshPayload.version,
    };

    // Aktifkan keyring baru sementara ENCRYPTION_KEY lama tetap dipertahankan
    process.env.ENCRYPTION_KEYS = JSON.stringify({
      [newKey.keyId]: { key: newKey.keyHex, status: "active" },
    });
    process.env.ENCRYPTION_ACTIVE_KEY_ID = newKey.keyId;

    expect(decryptData(legacyPayload, aad)).toBe(plaintext);
    expect(encryptData("baru", aad).keyId).toBe("k-v2");
  });

  // ── 4 & 5. Rotasi kunci & data lama tetap terbaca ────────────────────────────
  it("4 & 5. rotasi kunci berhasil dan data sebelum rotasi tetap dapat didekripsi", async () => {
    const keyV1 = generateEncryptionKey("k-v1", "active");
    const keyV2 = generateEncryptionKey("k-v2", "active");
    delete process.env.ENCRYPTION_KEY;

    // Enkripsi data awal dengan k-v1
    process.env.ENCRYPTION_KEYS = JSON.stringify({
      [keyV1.keyId]: { key: keyV1.keyHex, status: "active" },
    });
    process.env.ENCRYPTION_ACTIVE_KEY_ID = keyV1.keyId;

    const aad = "wificheck:assessment:v1:rot-1:ssid";
    const originalPlaintext = "WiFi-Rotasi-Uji";
    const payloadV1 = encryptData(originalPlaintext, aad);
    expect(payloadV1.keyId).toBe("k-v1");

    // Rotasi: k-v1 menjadi decrypt_only, k-v2 menjadi active
    process.env.ENCRYPTION_KEYS = JSON.stringify({
      [keyV1.keyId]: { key: keyV1.keyHex, status: "decrypt_only" },
      [keyV2.keyId]: { key: keyV2.keyHex, status: "active" },
    });
    process.env.ENCRYPTION_ACTIVE_KEY_ID = keyV2.keyId;

    // Data lama (k-v1) tetap bisa dibaca
    expect(decryptData(payloadV1, aad)).toBe(originalPlaintext);

    // Rotasi payload tunggal
    const rotated = rotateEncryptedPayload(payloadV1, aad, "k-v2");
    expect(rotated.rotated).toBe(true);
    if (rotated.rotated) {
      expect(rotated.payload.keyId).toBe("k-v2");
      expect(decryptData(rotated.payload, aad)).toBe(originalPlaintext);

      // Idempoten: rotasi kedua pada payload k-v2 dilewati
      const secondRun = rotateEncryptedPayload(rotated.payload, aad, "k-v2");
      expect(secondRun.rotated).toBe(false);
    }

    // Uji runner runKeyRotation terhadap mock DB client
    const updatedAssessments: Array<Record<string, unknown>> = [];
    const mockDb: RotationDbClient = {
      assessment: {
        findMany: async () => [
          {
            id: "rot-1",
            ssid_enc: payloadV1,
          },
        ],
        update: async ({ data }) => {
          updatedAssessments.push(data);
        },
      },
      finding: {
        findMany: async () => [],
        update: async () => undefined,
      },
    };

    const report = await runKeyRotation(mockDb);
    expect(report.targetKeyId).toBe("k-v2");
    expect(report.assessment.rotated).toBe(1);
    expect(report.assessment.failed).toBe(0);
    expect(updatedAssessments).toHaveLength(1);
    const rotatedField = updatedAssessments[0].ssid_enc as EncryptedPayload;
    expect(rotatedField.keyId).toBe("k-v2");
    expect(decryptData(rotatedField, aad)).toBe(originalPlaintext);
  });

  // ── 6. Key tidak dikenal ditolak ─────────────────────────────────────────────
  it("6. menolak dekripsi ketika keyId tidak dikenal dalam keyring", () => {
    const keyV1 = generateEncryptionKey("k-v1", "active");
    delete process.env.ENCRYPTION_KEY;
    process.env.ENCRYPTION_KEYS = JSON.stringify({
      [keyV1.keyId]: { key: keyV1.keyHex, status: "active" },
    });
    process.env.ENCRYPTION_ACTIVE_KEY_ID = keyV1.keyId;

    const payload = encryptData("rahasia", "aad:unknown");
    const forgedPayload: EncryptedPayload = {
      ...payload,
      keyId: "k-tidak-ada",
    };

    expect(() => decryptData(forgedPayload, "aad:unknown")).toThrow(
      /tidak dikenal/,
    );
  });

  // ── 7. Key revoked ditolak ───────────────────────────────────────────────────
  it("7. menolak kunci berstatus revoked untuk enkripsi maupun dekripsi", () => {
    const keyV1 = generateEncryptionKey("k-v1", "active");
    delete process.env.ENCRYPTION_KEY;
    process.env.ENCRYPTION_KEYS = JSON.stringify({
      [keyV1.keyId]: { key: keyV1.keyHex, status: "active" },
    });
    process.env.ENCRYPTION_ACTIVE_KEY_ID = keyV1.keyId;

    const payload = encryptData("rahasia", "aad:revoked");

    // Cabut kunci k-v1
    process.env.ENCRYPTION_KEYS = JSON.stringify({
      [keyV1.keyId]: { key: keyV1.keyHex, status: "revoked" },
    });

    expect(() => decryptData(payload, "aad:revoked")).toThrow(/revoked|dicabut/);
    expect(() => getDecryptionKey("k-v1")).toThrow(/revoked|dicabut/);
    expect(() => getActiveEncryptionKey()).toThrow(/active|revoked|tidak boleh/);
  });

  // ── 8. Key decrypt_only tidak boleh digunakan untuk enkripsi baru ────────────
  it("8. menolak kunci decrypt_only sebagai active key untuk enkripsi baru", () => {
    const keyV1 = generateEncryptionKey("k-v1", "decrypt_only");
    delete process.env.ENCRYPTION_KEY;
    process.env.ENCRYPTION_KEYS = JSON.stringify({
      [keyV1.keyId]: { key: keyV1.keyHex, status: "decrypt_only" },
    });
    process.env.ENCRYPTION_ACTIVE_KEY_ID = keyV1.keyId;

    expect(() => encryptData("data baru", "aad:dec-only")).toThrow(
      /decrypt_only/,
    );
  });

  // ── 9. Validasi hanya satu active key & metadata aman tanpa keyHex ───────────
  it("9. menolak konfigurasi lebih dari satu kunci active dan menyembunyikan material kunci dari metadata", () => {
    const k1 = generateEncryptionKey("k-v1", "active");
    const k2 = generateEncryptionKey("k-v2", "active");
    delete process.env.ENCRYPTION_KEY;
    process.env.ENCRYPTION_KEYS = JSON.stringify({
      [k1.keyId]: { key: k1.keyHex, status: "active" },
      [k2.keyId]: { key: k2.keyHex, status: "active" },
    });
    delete process.env.ENCRYPTION_ACTIVE_KEY_ID;

    expect(() => getActiveEncryptionKey()).toThrow(/SATU kunci/);

    process.env.ENCRYPTION_KEYS = JSON.stringify({
      [k1.keyId]: { key: k1.keyHex, status: "decrypt_only" },
      [k2.keyId]: { key: k2.keyHex, status: "active" },
    });
    const safeList = listRegisteredKeys();
    expect(safeList).toEqual([
      { keyId: "k-v1", status: "decrypt_only" },
      { keyId: "k-v2", status: "active" },
    ]);
    expect(JSON.stringify(safeList)).not.toContain(k1.keyHex);
    expect(JSON.stringify(safeList)).not.toContain(k2.keyHex);
  });
});
