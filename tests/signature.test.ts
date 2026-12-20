/**
 * tests/signature.test.ts
 *
 * Pengujian unit untuk modul lib/signature.ts (Digital Signature Ed25519).
 * Seluruh data dan pasangan kunci yang digunakan adalah SINTETIS khusus pengujian.
 */

import { afterEach, describe, expect, it } from "vitest";
import {
  DEFAULT_SIGNING_KEY_ID,
  INVALIDATED_SIGNATURE_DATA,
  SIGNATURE_ALGORITHM,
  canonicalizeReport,
  computeReportDigest,
  generateEd25519KeyPair,
  isSigningConfigured,
  signReport,
  verifyReportSignature,
  type SignableReportPayload,
} from "../lib/signature";

function buildSyntheticReport(
  overrides?: Partial<SignableReportPayload>,
): SignableReportPayload {
  return {
    id: "11111111-2222-4333-8444-555555555555",
    ssid: "Lab-WiFi-Sintetis",
    securityProtocol: "wpa2",
    passwordProtection: "enabled",
    wpsEnabled: "disabled",
    firmwareStatus: "up-to-date",
    notes: "Laporan uji sintetis tanpa data pengguna asli.",
    riskLevel: "low",
    summary: "Konfigurasi jaringan berada pada tingkat risiko rendah.",
    recommendations: [
      "Pertimbangkan peningkatan ke WPA3 jika perangkat mendukung.",
      "Lakukan pemeriksaan firmware secara berkala.",
    ],
    findings: [
      {
        title: "Protokol WPA2 Aktif",
        description: "Jaringan menggunakan WPA2 yang relatif aman.",
        severity: "low",
        isManual: false,
      },
      {
        title: "Catatan Auditor",
        description: "Sinyal terpantau stabil di ruang laboratorium.",
        severity: "low",
        isManual: true,
      },
    ],
    createdAt: "2026-12-21T01:00:00.000Z",
    ...overrides,
  };
}

describe("lib/signature – Ed25519 Digital Signature", () => {
  const originalPrivateKey = process.env.SIGNING_PRIVATE_KEY;
  const originalPublicKey = process.env.SIGNING_PUBLIC_KEY;
  const originalPublicKeys = process.env.SIGNING_PUBLIC_KEYS;
  const originalKeyId = process.env.SIGNING_KEY_ID;

  afterEach(() => {
    if (originalPrivateKey === undefined) delete process.env.SIGNING_PRIVATE_KEY;
    else process.env.SIGNING_PRIVATE_KEY = originalPrivateKey;

    if (originalPublicKey === undefined) delete process.env.SIGNING_PUBLIC_KEY;
    else process.env.SIGNING_PUBLIC_KEY = originalPublicKey;

    if (originalPublicKeys === undefined) delete process.env.SIGNING_PUBLIC_KEYS;
    else process.env.SIGNING_PUBLIC_KEYS = originalPublicKeys;

    if (originalKeyId === undefined) delete process.env.SIGNING_KEY_ID;
    else process.env.SIGNING_KEY_ID = originalKeyId;
  });

  // ── 1. Laporan valid berhasil ditandatangani ─────────────────────────────────
  it("1. menandatangani laporan valid dan menghasilkan metadata lengkap", () => {
    const keyPair = generateEd25519KeyPair("ed25519-test-v1");
    const report = buildSyntheticReport();

    const sig = signReport(report, {
      privateKeyPem: keyPair.privateKeyPem,
      keyId: keyPair.keyId,
    });

    expect(sig.signatureAlgorithm).toBe(SIGNATURE_ALGORITHM);
    expect(sig.signatureKeyId).toBe("ed25519-test-v1");
    expect(sig.signedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(Buffer.from(sig.signature, "base64").length).toBe(64);
  });

  // ── 2. Tanda tangan valid berhasil diverifikasi ──────────────────────────────
  it("2. memverifikasi tanda tangan valid menggunakan public key yang sesuai", () => {
    const keyPair = generateEd25519KeyPair("ed25519-test-v1");
    const report = buildSyntheticReport();

    const sig = signReport(report, {
      privateKeyPem: keyPair.privateKeyPem,
      keyId: keyPair.keyId,
    });

    const result = verifyReportSignature(report, sig, {
      publicKeysById: {
        [keyPair.keyId]: keyPair.publicKeyPem,
      },
    });

    expect(result.status).toBe("valid");
    expect(result.algorithm).toBe("ed25519");
    expect(result.keyId).toBe("ed25519-test-v1");
    expect(result.payloadDigest).toBe(computeReportDigest(report));
  });

  // ── 3. Laporan yang isinya diubah gagal diverifikasi ─────────────────────────
  it("3. menolak tanda tangan ketika isi laporan diubah", () => {
    const keyPair = generateEd25519KeyPair("ed25519-test-v1");
    const report = buildSyntheticReport();

    const sig = signReport(report, {
      privateKeyPem: keyPair.privateKeyPem,
      keyId: keyPair.keyId,
    });

    const tamperedReport = buildSyntheticReport({
      riskLevel: "high",
      summary: "Laporan telah dimodifikasi.",
    });

    const result = verifyReportSignature(tamperedReport, sig, {
      publicKeysById: {
        [keyPair.keyId]: keyPair.publicKeyPem,
      },
    });

    expect(result.status).toBe("invalid");
  });

  // ── 3b. Perubahan pada finding gagal diverifikasi ────────────────────────────
  it("3b. menolak tanda tangan ketika salah satu finding diubah", () => {
    const keyPair = generateEd25519KeyPair("ed25519-test-v1");
    const report = buildSyntheticReport();

    const sig = signReport(report, {
      privateKeyPem: keyPair.privateKeyPem,
      keyId: keyPair.keyId,
    });

    const tamperedReport = buildSyntheticReport({
      findings: [
        report.findings[0],
        { ...report.findings[1], severity: "high" },
      ],
    });

    const result = verifyReportSignature(tamperedReport, sig, {
      publicKeysById: {
        [keyPair.keyId]: keyPair.publicKeyPem,
      },
    });

    expect(result.status).toBe("invalid");
  });

  // ── 4. Tanda tangan yang dimodifikasi gagal diverifikasi ─────────────────────
  it("4. menolak tanda tangan yang dimodifikasi", () => {
    const keyPair = generateEd25519KeyPair("ed25519-test-v1");
    const report = buildSyntheticReport();

    const sig = signReport(report, {
      privateKeyPem: keyPair.privateKeyPem,
      keyId: keyPair.keyId,
    });

    const sigBytes = Buffer.from(sig.signature, "base64");
    sigBytes[0] = sigBytes[0] ^ 0xff; // Flip byte pertama
    const tamperedSig = {
      ...sig,
      signature: sigBytes.toString("base64"),
    };

    const result = verifyReportSignature(report, tamperedSig, {
      publicKeysById: {
        [keyPair.keyId]: keyPair.publicKeyPem,
      },
    });

    expect(result.status).toBe("invalid");
  });

  // ── 5. Public key yang tidak sesuai gagal memverifikasi tanda tangan ─────────
  it("5. menolak tanda tangan jika public key tidak sesuai", () => {
    const keyPairA = generateEd25519KeyPair("ed25519-test-v1");
    const keyPairB = generateEd25519KeyPair("ed25519-test-v1");
    const report = buildSyntheticReport();

    const sig = signReport(report, {
      privateKeyPem: keyPairA.privateKeyPem,
      keyId: keyPairA.keyId,
    });

    const result = verifyReportSignature(report, sig, {
      publicKeysById: {
        [keyPairA.keyId]: keyPairB.publicKeyPem,
      },
    });

    expect(result.status).toBe("invalid");
  });

  // ── 6. Laporan belum ditandatangani ──────────────────────────────────────────
  it("6. mengembalikan status 'unsigned' untuk laporan tanpa tanda tangan", () => {
    const report = buildSyntheticReport();

    const result = verifyReportSignature(report, null);

    expect(result.status).toBe("unsigned");
    expect(result.payloadDigest).toHaveLength(64);
  });

  // ── 7. Key ID tidak ditemukan ────────────────────────────────────────────────
  it("7. mengembalikan status 'key_not_found' jika public key untuk keyId tidak terdaftar", () => {
    const keyPair = generateEd25519KeyPair("ed25519-old");
    const otherKeyPair = generateEd25519KeyPair("ed25519-new");
    const report = buildSyntheticReport();

    const sig = signReport(report, {
      privateKeyPem: keyPair.privateKeyPem,
      keyId: keyPair.keyId,
    });

    const result = verifyReportSignature(report, sig, {
      publicKeysById: {
        [otherKeyPair.keyId]: otherKeyPair.publicKeyPem,
      },
    });

    expect(result.status).toBe("key_not_found");
    expect(result.keyId).toBe("ed25519-old");
  });

  // ── 8. Canonicalisasi deterministik tidak bergantung urutan findings ─────────
  it("8. menghasilkan representasi kanonis identik walau urutan findings berbeda", () => {
    const reportA = buildSyntheticReport();
    const reportB = buildSyntheticReport({
      findings: [...reportA.findings].reverse(),
    });

    expect(canonicalizeReport(reportA)).toBe(canonicalizeReport(reportB));

    const keyPair = generateEd25519KeyPair("ed25519-order");
    const sig = signReport(reportA, {
      privateKeyPem: keyPair.privateKeyPem,
      keyId: keyPair.keyId,
    });

    const verifyReversed = verifyReportSignature(reportB, sig, {
      publicKeysById: {
        [keyPair.keyId]: keyPair.publicKeyPem,
      },
    });

    expect(verifyReversed.status).toBe("valid");
  });

  // ── 9. Mendukung environment variable SIGNING_PUBLIC_KEYS & keyId ────────────
  it("9. memverifikasi multi-key berdasarkan keyId dari env SIGNING_PUBLIC_KEYS", () => {
    const keyV1 = generateEd25519KeyPair("ed25519-v1");
    const keyV2 = generateEd25519KeyPair("ed25519-v2");
    const report = buildSyntheticReport();

    process.env.SIGNING_PRIVATE_KEY = keyV1.privateKeyPem;
    process.env.SIGNING_KEY_ID = keyV1.keyId;
    process.env.SIGNING_PUBLIC_KEYS = JSON.stringify({
      [keyV1.keyId]: keyV1.publicKeyPem,
      [keyV2.keyId]: keyV2.publicKeyPem,
    });

    expect(isSigningConfigured()).toBe(true);
    const sigV1 = signReport(report);
    expect(sigV1.signatureKeyId).toBe(DEFAULT_SIGNING_KEY_ID);

    // Ganti kunci aktif ke v2, tanda tangan v1 tetap harus valid
    process.env.SIGNING_PRIVATE_KEY = keyV2.privateKeyPem;
    process.env.SIGNING_KEY_ID = keyV2.keyId;

    const verifyV1 = verifyReportSignature(report, sigV1);
    expect(verifyV1.status).toBe("valid");
    expect(verifyV1.keyId).toBe("ed25519-v1");

    const sigV2 = signReport(report);
    const verifyV2 = verifyReportSignature(report, sigV2);
    expect(verifyV2.status).toBe("valid");
    expect(verifyV2.keyId).toBe("ed25519-v2");
  });

  // ── 10. Invalidasi metadata tanda tangan ─────────────────────────────────────
  it("10. menyediakan objek invalidasi yang mengosongkan seluruh kolom tanda tangan", () => {
    expect(INVALIDATED_SIGNATURE_DATA).toEqual({
      signature: null,
      signatureAlgorithm: null,
      signatureKeyId: null,
      signedAt: null,
    });
  });
});
