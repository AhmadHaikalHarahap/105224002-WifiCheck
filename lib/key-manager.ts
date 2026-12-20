/**
 * lib/key-manager.ts
 *
 * Modul manajemen siklus hidup kunci enkripsi AES-256-GCM (kripto-v0.3).
 *
 * PENTING: Modul ini HANYA boleh dijalankan di lingkungan server (`import "server-only"`).
 * Jangan pernah menyimpan kunci asli di repository, database, atau mencetaknya ke log.
 *
 * Fitur:
 * - Pembangkitan kunci AES-256 menggunakan randomBytes(32).
 * - Multi-key registry dengan keyId dan status: active | decrypt_only | revoked.
 * - Hanya SATU kunci active yang boleh digunakan untuk enkripsi baru.
 * - Kunci decrypt_only hanya diizinkan untuk dekripsi data lama.
 * - Kunci revoked ditolak untuk enkripsi maupun dekripsi.
 * - Kompatibilitas mundur dengan env ENCRYPTION_KEY tunggal (legacy-v1).
 */

import "server-only";

import { randomBytes } from "node:crypto";

// ── Konstanta ──────────────────────────────────────────────────────────────────

export const AES_KEY_BYTES = 32; // 256 bit
export const LEGACY_DEFAULT_KEY_ID = "legacy-v1" as const;

const HEX_RE = /^[0-9a-fA-F]+$/;
const KEY_ID_RE = /^[a-zA-Z0-9._-]+$/;
const VALID_STATUSES = new Set<KeyStatus>(["active", "decrypt_only", "revoked"]);

// ── Tipe Publik ────────────────────────────────────────────────────────────────

export type KeyStatus = "active" | "decrypt_only" | "revoked";

export interface GeneratedEncryptionKey {
  keyId: string;
  keyHex: string;
  status: KeyStatus;
}

export interface SafeKeyMetadata {
  keyId: string;
  status: KeyStatus;
}

export interface ResolvedEncryptionKey {
  keyId: string;
  status: KeyStatus;
  key: Buffer;
}

interface RawKeyConfigEntry {
  key?: unknown;
  status?: unknown;
}

// ── Pembangkitan Kunci ─────────────────────────────────────────────────────────

/**
 * Membangkitkan kunci AES-256 (32 byte) acak menggunakan CSPRNG bawaan Node.js.
 */
export function generateEncryptionKey(
  keyId: string = `k-${Date.now()}`,
  status: KeyStatus = "active",
): GeneratedEncryptionKey {
  const validId = validateKeyId(keyId);
  if (!VALID_STATUSES.has(status)) {
    throw new Error(`Status kunci tidak valid: '${String(status)}'.`);
  }

  return {
    keyId: validId,
    keyHex: randomBytes(AES_KEY_BYTES).toString("hex"),
    status,
  };
}

// ── Validasi ───────────────────────────────────────────────────────────────────

export function validateKeyId(keyId: unknown): string {
  if (typeof keyId !== "string" || keyId.trim() === "") {
    throw new Error("keyId tidak boleh kosong.");
  }
  const trimmed = keyId.trim();
  if (trimmed.length > 64 || !KEY_ID_RE.test(trimmed)) {
    throw new Error(
      "Format keyId tidak valid. Gunakan karakter [a-zA-Z0-9._-] maksimal 64 karakter.",
    );
  }
  return trimmed;
}

/**
 * Memvalidasi string hex 64 karakter (32 byte).
 * Pesan error TIDAK pernah menyertakan nilai kunci mentah.
 */
export function validateKeyHex(raw: unknown, label: string): Buffer {
  if (typeof raw !== "string" || raw.trim() === "") {
    throw new Error(
      `${label} tidak ditemukan atau kosong. ` +
        `Atur environment variable ${label} dengan nilai hex 64 karakter.`,
    );
  }

  const trimmed = raw.trim();

  if (trimmed.length !== AES_KEY_BYTES * 2) {
    throw new Error(
      `${label} harus tepat ${AES_KEY_BYTES * 2} karakter hex (${AES_KEY_BYTES} byte), ` +
        `namun diterima ${trimmed.length} karakter.`,
    );
  }

  if (!HEX_RE.test(trimmed)) {
    throw new Error(
      `${label} mengandung karakter tidak valid. ` +
        "Hanya karakter hex [0-9a-fA-F] yang diizinkan.",
    );
  }

  return Buffer.from(trimmed, "hex");
}

function validateKeyStatus(raw: unknown, keyId: string): KeyStatus {
  if (raw === undefined) {
    return "decrypt_only";
  }
  if (typeof raw !== "string" || !VALID_STATUSES.has(raw as KeyStatus)) {
    throw new Error(
      `Status kunci untuk '${keyId}' tidak valid. ` +
        "Gunakan 'active', 'decrypt_only', atau 'revoked'.",
    );
  }
  return raw as KeyStatus;
}

// ── Pemuatan Keyring dari Environment ──────────────────────────────────────────

export interface KeyringState {
  activeKeyId: string | null;
  entries: Map<string, ResolvedEncryptionKey>;
}

/**
 * Memuat dan memvalidasi konfigurasi keyring dari environment server:
 * - `ENCRYPTION_KEYS`: JSON object `{ "<keyId>": { "key": "<64-hex>", "status": "active|decrypt_only|revoked" } }`
 * - `ENCRYPTION_ACTIVE_KEY_ID`: keyId aktif (opsional jika tepat 1 kunci berstatus "active")
 * - `ENCRYPTION_KEY`: format lama (kompatibilitas mundur; didaftarkan sebagai `legacy-v1`)
 */
export function loadKeyring(
  env: NodeJS.ProcessEnv = process.env,
): KeyringState {
  const entries = new Map<string, ResolvedEncryptionKey>();
  const rawKeys = env.ENCRYPTION_KEYS?.trim();
  const rawActiveId = env.ENCRYPTION_ACTIVE_KEY_ID?.trim();
  const rawLegacyKey = env.ENCRYPTION_KEY;

  let activeKeyId: string | null = null;

  if (rawKeys) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawKeys);
    } catch {
      throw new Error("ENCRYPTION_KEYS bukan JSON yang valid.");
    }

    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error(
        "ENCRYPTION_KEYS harus berupa objek JSON dengan pasangan keyId -> { key, status }.",
      );
    }

    const activeCandidates: string[] = [];

    for (const [rawId, rawEntry] of Object.entries(
      parsed as Record<string, unknown>,
    )) {
      const keyId = validateKeyId(rawId);

      if (
        rawEntry === null ||
        typeof rawEntry !== "object" ||
        Array.isArray(rawEntry)
      ) {
        throw new Error(
          `Entri kunci '${keyId}' pada ENCRYPTION_KEYS harus berupa objek { key, status }.`,
        );
      }

      const entry = rawEntry as RawKeyConfigEntry;
      const key = validateKeyHex(entry.key, `ENCRYPTION_KEYS['${keyId}'].key`);
      const status = validateKeyStatus(entry.status, keyId);

      if (status === "active") {
        activeCandidates.push(keyId);
      }

      entries.set(keyId, { keyId, status, key });
    }

    if (activeCandidates.length > 1) {
      throw new Error(
        "Konfigurasi tidak valid: hanya boleh ada SATU kunci berstatus 'active'.",
      );
    }

    if (rawActiveId) {
      const validatedActiveId = validateKeyId(rawActiveId);
      const selected = entries.get(validatedActiveId);
      if (!selected) {
        throw new Error(
          `ENCRYPTION_ACTIVE_KEY_ID '${validatedActiveId}' tidak ditemukan di ENCRYPTION_KEYS.`,
        );
      }
      if (selected.status !== "active") {
        throw new Error(
          `Kunci '${validatedActiveId}' berstatus '${selected.status}' dan tidak boleh menjadi kunci aktif untuk enkripsi baru.`,
        );
      }
      activeKeyId = validatedActiveId;
    } else if (activeCandidates.length === 1) {
      activeKeyId = activeCandidates[0];
    }

    // Kompatibilitas mundur: bila ENCRYPTION_KEY lama masih disetel dan belum
    // ada di keyring, daftarkan sebagai decrypt_only agar payload lama tanpa keyId tetap terbaca.
    if (rawLegacyKey && rawLegacyKey.trim() !== "" && !entries.has(LEGACY_DEFAULT_KEY_ID)) {
      const legacyBuf = validateKeyHex(rawLegacyKey, "ENCRYPTION_KEY");
      entries.set(LEGACY_DEFAULT_KEY_ID, {
        keyId: LEGACY_DEFAULT_KEY_ID,
        status: "decrypt_only",
        key: legacyBuf,
      });
    }

    return { activeKeyId, entries };
  }

  // Jalur kompatibilitas penuh: hanya ENCRYPTION_KEY tunggal yang digunakan (v0.2 / v0.3 awal)
  const legacyBuf = validateKeyHex(rawLegacyKey, "ENCRYPTION_KEY");
  const singleKeyId = rawActiveId ? validateKeyId(rawActiveId) : LEGACY_DEFAULT_KEY_ID;
  entries.set(singleKeyId, {
    keyId: singleKeyId,
    status: "active",
    key: legacyBuf,
  });

  return {
    activeKeyId: singleKeyId,
    entries,
  };
}

// ── Akses Kunci Aman ───────────────────────────────────────────────────────────

/**
 * Mengambil kunci aktif yang SAH digunakan untuk enkripsi baru.
 * Menolak kunci berstatus decrypt_only atau revoked.
 */
export function getActiveEncryptionKey(
  env: NodeJS.ProcessEnv = process.env,
): ResolvedEncryptionKey {
  const keyring = loadKeyring(env);

  if (!keyring.activeKeyId) {
    throw new Error(
      "Tidak ada kunci enkripsi berstatus 'active' yang dikonfigurasi.",
    );
  }

  const entry = keyring.entries.get(keyring.activeKeyId);
  if (!entry) {
    throw new Error(
      `Kunci aktif '${keyring.activeKeyId}' tidak ditemukan dalam keyring.`,
    );
  }

  if (entry.status !== "active") {
    throw new Error(
      `Kunci '${entry.keyId}' berstatus '${entry.status}' dan tidak diizinkan untuk enkripsi baru.`,
    );
  }

  return entry;
}

/**
 * Mengambil kunci untuk dekripsi berdasarkan keyId.
 * - Jika `keyId` kosong/undefined (payload legacy v1), gunakan `legacy-v1` atau kunci aktif tunggal.
 * - Menolak keyId yang tidak dikenal.
 * - Menolak kunci berstatus `revoked`.
 */
export function getDecryptionKey(
  keyId?: string | null,
  env: NodeJS.ProcessEnv = process.env,
): ResolvedEncryptionKey {
  const keyring = loadKeyring(env);

  if (keyId === undefined || keyId === null || keyId.trim() === "") {
    const legacy = keyring.entries.get(LEGACY_DEFAULT_KEY_ID);
    if (legacy) {
      if (legacy.status === "revoked") {
        throw new Error(
          `Kunci '${legacy.keyId}' telah dicabut (revoked) dan tidak boleh digunakan.`,
        );
      }
      return legacy;
    }

    if (keyring.activeKeyId) {
      const active = keyring.entries.get(keyring.activeKeyId);
      if (active && active.status !== "revoked") {
        return active;
      }
    }

    throw new Error(
      "Kunci legacy untuk payload tanpa keyId tidak ditemukan.",
    );
  }

  const validId = validateKeyId(keyId);
  const entry = keyring.entries.get(validId);

  if (!entry) {
    throw new Error(
      `Versi kunci '${validId}' tidak dikenal dalam keyring.`,
    );
  }

  if (entry.status === "revoked") {
    throw new Error(
      `Kunci '${validId}' telah dicabut (revoked) dan tidak boleh digunakan.`,
    );
  }

  return entry;
}

/**
 * Mengembalikan daftar metadata kunci yang aman untuk ditampilkan/diaudit.
 * Tidak pernah mengembalikan nilai kunci asli (key material).
 */
export function listRegisteredKeys(
  env: NodeJS.ProcessEnv = process.env,
): SafeKeyMetadata[] {
  const keyring = loadKeyring(env);
  return Array.from(keyring.entries.values()).map(({ keyId, status }) => ({
    keyId,
    status,
  }));
}
