/**
 * lib/signature.ts
 *
 * Modul Digital Signature Ed25519 untuk laporan keamanan WiFi Check (kripto-v0.3).
 *
 * PENTING: Modul ini HANYA boleh diimpor dari lingkungan server (Server Components,
 * Server Actions, Route Handlers, atau script server). Dilindungi oleh `import "server-only"`.
 *
 * Ketentuan:
 * - Algoritma : Ed25519 melalui modul bawaan `node:crypto`
 * - Private key: hanya dari env server (SIGNING_PRIVATE_KEY), format PEM PKCS#8 (atau base64 PEM)
 * - Public key : dari env server (SIGNING_PUBLIC_KEY dan/atau SIGNING_PUBLIC_KEYS JSON map by keyId)
 * - Key ID     : SIGNING_KEY_ID (default: "ed25519-v1")
 * - Canonicalisasi deterministik mencakup seluruh field laporan termasuk findings yang diurutkan.
 */

import "server-only";

import {
  createHash,
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  sign,
  verify,
  type KeyObject,
} from "node:crypto";

// ── Konstanta ──────────────────────────────────────────────────────────────────

export const SIGNATURE_ALGORITHM = "ed25519" as const;
export const SIGNATURE_SCHEMA_VERSION = 1 as const;
export const DEFAULT_SIGNING_KEY_ID = "ed25519-v1" as const;

export const INVALIDATED_SIGNATURE_DATA = {
  signature: null,
  signatureAlgorithm: null,
  signatureKeyId: null,
  signedAt: null,
} as const;

// ── Tipe Publik ────────────────────────────────────────────────────────────────

export interface SignableFinding {
  title: string;
  description: string;
  severity: string;
  isManual: boolean;
}

export interface SignableReportPayload {
  id: string;
  ssid: string;
  securityProtocol: string;
  passwordProtection: string;
  wpsEnabled: string;
  firmwareStatus: string;
  notes: string;
  riskLevel: string;
  summary: string;
  recommendations: string[];
  findings: SignableFinding[];
  createdAt: string | Date;
}

export interface SignatureMetadata {
  signature: string;
  signatureAlgorithm: typeof SIGNATURE_ALGORITHM;
  signatureKeyId: string;
  signedAt: string;
}

export interface StoredSignatureMetadata {
  signature?: string | null;
  signatureAlgorithm?: string | null;
  signatureKeyId?: string | null;
  signedAt?: string | Date | null;
}

export type SignatureStatus =
  | "valid"
  | "invalid"
  | "unsigned"
  | "key_not_found";

export interface SignatureVerificationResult {
  status: SignatureStatus;
  algorithm?: string;
  keyId?: string;
  signedAt?: string;
  payloadDigest?: string;
  reason?: string;
}

export interface Ed25519KeyPairPem {
  keyId: string;
  privateKeyPem: string;
  publicKeyPem: string;
}

export interface SignOptions {
  privateKeyPem?: string;
  keyId?: string;
  signedAt?: Date;
}

export interface VerifyOptions {
  publicKeysById?: Record<string, string>;
}

// ── Util Normalisasi Key PEM ───────────────────────────────────────────────────

/**
 * Menormalkan input PEM yang mungkin disimpan sebagai:
 * - Multi-line PEM asli
 * - Single-line PEM dengan escape `\n`
 * - String base64 yang mengenkode PEM
 */
function normalizePem(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new Error("Material kunci Ed25519 kosong.");
  }

  const withNewlines = trimmed.includes("\\n")
    ? trimmed.replace(/\\n/g, "\n")
    : trimmed;

  if (withNewlines.includes("-----BEGIN ")) {
    return withNewlines;
  }

  const decoded = Buffer.from(trimmed, "base64").toString("utf8").trim();
  if (decoded.includes("-----BEGIN ")) {
    return decoded;
  }

  throw new Error("Format kunci Ed25519 tidak valid (harus PEM atau base64 PEM).");
}

function parseEd25519PrivateKey(pem: string): KeyObject {
  const normalized = normalizePem(pem);
  const key = createPrivateKey({ key: normalized, format: "pem" });
  if (key.asymmetricKeyType !== "ed25519") {
    throw new Error("Private key yang dikonfigurasi bukan bertipe Ed25519.");
  }
  return key;
}

function parseEd25519PublicKey(pem: string): KeyObject {
  const normalized = normalizePem(pem);
  const key = createPublicKey({ key: normalized, format: "pem" });
  if (key.asymmetricKeyType !== "ed25519") {
    throw new Error("Public key yang dikonfigurasi bukan bertipe Ed25519.");
  }
  return key;
}

// ── Pembangkitan & Pembacaan Kunci ─────────────────────────────────────────────

/**
 * Membangkitkan pasangan kunci Ed25519 baru (PKCS#8 private key, SPKI public key).
 */
export function generateEd25519KeyPair(
  keyId: string = DEFAULT_SIGNING_KEY_ID,
): Ed25519KeyPairPem {
  const trimmedId = keyId.trim();
  if (!trimmedId) {
    throw new Error("keyId tidak boleh kosong.");
  }

  const { privateKey, publicKey } = generateKeyPairSync("ed25519", {
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
    publicKeyEncoding: { type: "spki", format: "pem" },
  });

  return {
    keyId: trimmedId,
    privateKeyPem: privateKey,
    publicKeyPem: publicKey,
  };
}

/**
 * Mendapatkan keyId penandatanganan aktif dari environment variable.
 */
export function getActiveSigningKeyId(): string {
  const raw = process.env.SIGNING_KEY_ID?.trim();
  return raw && raw.length > 0 ? raw : DEFAULT_SIGNING_KEY_ID;
}

/**
 * Memeriksa apakah private key penandatanganan sudah tersedia di environment server.
 * Tidak pernah mengembalikan atau mencatat isi private key.
 */
export function isSigningConfigured(): boolean {
  const raw = process.env.SIGNING_PRIVATE_KEY;
  return typeof raw === "string" && raw.trim().length > 0;
}

/**
 * Memuat private key penandatanganan dari environment server.
 */
function loadSigningPrivateKey(overridePem?: string): {
  key: KeyObject;
  keyId: string;
} {
  const rawPem = overridePem ?? process.env.SIGNING_PRIVATE_KEY;
  if (!rawPem || rawPem.trim() === "") {
    throw new Error(
      "SIGNING_PRIVATE_KEY tidak ditemukan di environment server.",
    );
  }

  const keyId = getActiveSigningKeyId();
  try {
    return {
      key: parseEd25519PrivateKey(rawPem),
      keyId,
    };
  } catch {
    throw new Error("Gagal memuat private key Ed25519 untuk penandatanganan.");
  }
}

/**
 * Memuat peta public key berdasarkan keyId dari environment server:
 * - `SIGNING_PUBLIC_KEYS`: JSON object `{ "<keyId>": "<pem-or-base64>" }`
 * - `SIGNING_PUBLIC_KEY`: public key tunggal untuk `SIGNING_KEY_ID` (default "ed25519-v1")
 * - Jika hanya `SIGNING_PRIVATE_KEY` yang tersedia untuk `activeKeyId`, public key dapat
 *   diturunkan secara otomatis dari private key tersebut.
 */
export function loadPublicKeyRegistry(
  override?: Record<string, string>,
): Record<string, string> {
  if (override) {
    return { ...override };
  }

  const registry: Record<string, string> = {};

  const mapRaw = process.env.SIGNING_PUBLIC_KEYS;
  if (mapRaw && mapRaw.trim() !== "") {
    let parsed: unknown;
    try {
      parsed = JSON.parse(mapRaw);
    } catch {
      throw new Error("SIGNING_PUBLIC_KEYS bukan JSON yang valid.");
    }

    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error("SIGNING_PUBLIC_KEYS harus berupa objek JSON keyId -> PEM.");
    }

    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof v === "string" && v.trim() !== "") {
        registry[k.trim()] = v;
      }
    }
  }

  const activeKeyId = getActiveSigningKeyId();
  const singlePublic = process.env.SIGNING_PUBLIC_KEY;
  if (singlePublic && singlePublic.trim() !== "") {
    registry[activeKeyId] = singlePublic;
  } else if (!registry[activeKeyId] && isSigningConfigured()) {
    try {
      const priv = parseEd25519PrivateKey(process.env.SIGNING_PRIVATE_KEY as string);
      registry[activeKeyId] = createPublicKey(priv).export({
        type: "spki",
        format: "pem",
      }) as string;
    } catch {
      // Abaikan; verifikasi akan melaporkan key_not_found atau error terkendali
    }
  }

  return registry;
}

// ── Canonicalisasi Deterministik Laporan ───────────────────────────────────────

function compareStrings(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

function normalizeIsoDate(value: string | Date): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new TypeError("Nilai createdAt pada laporan tidak valid.");
  }
  return date.toISOString();
}

/**
 * Menghasilkan representasi JSON kanonis yang deterministik untuk laporan WiFi Check.
 * Mencakup seluruh atribut laporan yang relevan, termasuk `findings` yang diurutkan
 * secara konsisten agar tidak bergantung pada urutan baris database.
 */
export function canonicalizeReport(report: SignableReportPayload): string {
  if (!report || typeof report !== "object") {
    throw new TypeError("Payload laporan wajib berupa objek.");
  }

  const normalizedFindings = [...(report.findings ?? [])]
    .map((finding) => ({
      description: String(finding.description).normalize("NFC"),
      isManual: Boolean(finding.isManual),
      severity: String(finding.severity).normalize("NFC"),
      title: String(finding.title).normalize("NFC"),
    }))
    .sort((a, b) => {
      const manualDiff = Number(a.isManual) - Number(b.isManual);
      if (manualDiff !== 0) return manualDiff;
      const severityDiff = compareStrings(a.severity, b.severity);
      if (severityDiff !== 0) return severityDiff;
      const titleDiff = compareStrings(a.title, b.title);
      if (titleDiff !== 0) return titleDiff;
      return compareStrings(a.description, b.description);
    });

  const normalizedRecommendations = (report.recommendations ?? []).map((item) =>
    String(item).normalize("NFC"),
  );

  // Urutan kunci objek dijaga tetap dan deterministik
  return JSON.stringify({
    createdAt: normalizeIsoDate(report.createdAt),
    findings: normalizedFindings,
    firmwareStatus: String(report.firmwareStatus).normalize("NFC"),
    id: String(report.id).trim(),
    notes: String(report.notes ?? "").normalize("NFC"),
    passwordProtection: String(report.passwordProtection).normalize("NFC"),
    recommendations: normalizedRecommendations,
    riskLevel: String(report.riskLevel).normalize("NFC"),
    schemaVersion: SIGNATURE_SCHEMA_VERSION,
    securityProtocol: String(report.securityProtocol).normalize("NFC"),
    ssid: String(report.ssid).normalize("NFC"),
    summary: String(report.summary).normalize("NFC"),
    wpsEnabled: String(report.wpsEnabled).normalize("NFC"),
  });
}

/**
 * Menghitung digest SHA-256 hex dari representasi kanonis laporan.
 */
export function computeReportDigest(report: SignableReportPayload): string {
  const canonical = canonicalizeReport(report);
  return createHash("sha256").update(canonical, "utf8").digest("hex");
}

// ── Penandatanganan & Verifikasi ───────────────────────────────────────────────

/**
 * Menandatangani laporan keamanan WiFi menggunakan Ed25519.
 */
export function signReport(
  report: SignableReportPayload,
  options?: SignOptions,
): SignatureMetadata {
  const canonical = canonicalizeReport(report);
  const { key, keyId: defaultKeyId } = loadSigningPrivateKey(
    options?.privateKeyPem,
  );
  const keyId = options?.keyId?.trim() || defaultKeyId;
  const signedAt = (options?.signedAt ?? new Date()).toISOString();

  const signatureBuffer = sign(null, Buffer.from(canonical, "utf8"), key);

  return {
    signature: signatureBuffer.toString("base64"),
    signatureAlgorithm: SIGNATURE_ALGORITHM,
    signatureKeyId: keyId,
    signedAt,
  };
}

/**
 * Memverifikasi tanda tangan Ed25519 terhadap representasi kanonis laporan.
 * Verifikasi WAJIB menggunakan public key yang sesuai dengan `signatureKeyId`.
 */
export function verifyReportSignature(
  report: SignableReportPayload,
  metadata: StoredSignatureMetadata | null | undefined,
  options?: VerifyOptions,
): SignatureVerificationResult {
  const payloadDigest = computeReportDigest(report);

  if (
    !metadata ||
    !metadata.signature ||
    metadata.signature.trim() === ""
  ) {
    return {
      status: "unsigned",
      payloadDigest,
      reason: "Laporan ini belum memiliki tanda tangan digital.",
    };
  }

  const algorithm = metadata.signatureAlgorithm?.trim() || "";
  const keyId = metadata.signatureKeyId?.trim() || "";
  const signedAt =
    metadata.signedAt instanceof Date
      ? metadata.signedAt.toISOString()
      : metadata.signedAt?.trim() || undefined;

  if (algorithm !== SIGNATURE_ALGORITHM) {
    return {
      status: "invalid",
      algorithm,
      keyId: keyId || undefined,
      signedAt,
      payloadDigest,
      reason: `Algoritma tanda tangan tidak didukung: ${algorithm || "tidak diketahui"}.`,
    };
  }

  if (!keyId) {
    return {
      status: "invalid",
      algorithm,
      signedAt,
      payloadDigest,
      reason: "Identitas kunci (keyId) tanda tangan tidak tersedia.",
    };
  }

  let registry: Record<string, string>;
  try {
    registry = loadPublicKeyRegistry(options?.publicKeysById);
  } catch {
    return {
      status: "key_not_found",
      algorithm,
      keyId,
      signedAt,
      payloadDigest,
      reason: "Konfigurasi public key tidak valid di server.",
    };
  }

  const publicKeyPem = registry[keyId];
  if (!publicKeyPem) {
    return {
      status: "key_not_found",
      algorithm,
      keyId,
      signedAt,
      payloadDigest,
      reason: `Public key untuk keyId '${keyId}' tidak ditemukan.`,
    };
  }

  let publicKey: KeyObject;
  try {
    publicKey = parseEd25519PublicKey(publicKeyPem);
  } catch {
    return {
      status: "invalid",
      algorithm,
      keyId,
      signedAt,
      payloadDigest,
      reason: `Public key untuk keyId '${keyId}' tidak valid.`,
    };
  }

  let signatureBuffer: Buffer;
  try {
    const trimmedSig = metadata.signature.trim();
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(trimmedSig) || trimmedSig.length % 4 !== 0) {
      throw new Error("Format base64 tidak valid.");
    }
    signatureBuffer = Buffer.from(trimmedSig, "base64");
    if (signatureBuffer.length !== 64) {
      throw new Error("Panjang tanda tangan Ed25519 harus 64 byte.");
    }
  } catch {
    return {
      status: "invalid",
      algorithm,
      keyId,
      signedAt,
      payloadDigest,
      reason: "Format tanda tangan digital tidak valid.",
    };
  }

  try {
    const canonical = canonicalizeReport(report);
    const isValid = verify(
      null,
      Buffer.from(canonical, "utf8"),
      publicKey,
      signatureBuffer,
    );

    if (isValid) {
      return {
        status: "valid",
        algorithm,
        keyId,
        signedAt,
        payloadDigest,
      };
    }

    return {
      status: "invalid",
      algorithm,
      keyId,
      signedAt,
      payloadDigest,
      reason:
        "Tanda tangan digital tidak cocok. Isi laporan atau tanda tangan mungkin telah diubah.",
    };
  } catch {
    return {
      status: "invalid",
      algorithm,
      keyId,
      signedAt,
      payloadDigest,
      reason: "Verifikasi tanda tangan gagal diproses.",
    };
  }
}
