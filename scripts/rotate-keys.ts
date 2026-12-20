/**
 * scripts/rotate-keys.ts
 *
 * Utilitas rotasi kunci enkripsi AES-256-GCM (re-enkripsi data lama ke active key).
 *
 * Ketentuan keamanan:
 * - Hanya dijalankan di lingkungan server dengan backup database yang sudah diverifikasi.
 * - Tidak mencetak plaintext, ciphertext, atau material kunci ke log.
 * - Idempoten: melewati kolom yang sudah menggunakan activeKeyId.
 * - Memverifikasi kecocokan plaintext sebelum dan sesudah re-enkripsi.
 * - Tidak otomatis dijalankan ketika diimpor dari Vitest.
 */

import "dotenv/config";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { prisma } from "../lib/prisma";
import { encryptData, decryptData, type EncryptedPayload } from "../lib/crypto";
import { getActiveEncryptionKey } from "../lib/key-manager";
import {
  buildAssessmentAad,
  buildFindingAad,
} from "../lib/assessment-crypto";

export interface RotationModelSummary {
  total: number;
  alreadyCurrent: number;
  rotated: number;
  skippedEmpty: number;
  failed: number;
}

export interface RotationReport {
  targetKeyId: string;
  assessment: RotationModelSummary;
  finding: RotationModelSummary;
  failedIds: Array<{ type: "Assessment" | "Finding"; id: string; reason: string }>;
}

const ASSESSMENT_ENC_FIELDS = [
  "ssid_enc",
  "securityProtocol_enc",
  "passwordProtection_enc",
  "wpsEnabled_enc",
  "firmwareStatus_enc",
  "notes_enc",
  "summary_enc",
  "recommendations_enc",
] as const;

const FINDING_ENC_FIELDS = ["title_enc", "description_enc"] as const;

export interface RotationDbClient {
  assessment: {
    findMany: (args?: unknown) => Promise<Array<Record<string, unknown>>>;
    update: (args: {
      where: { id: string };
      data: Record<string, unknown>;
    }) => Promise<unknown>;
  };
  finding: {
    findMany: (args?: unknown) => Promise<Array<Record<string, unknown>>>;
    update: (args: {
      where: { id: string };
      data: Record<string, unknown>;
    }) => Promise<unknown>;
  };
}

/**
 * Mengenkripsi ulang satu payload AES-256-GCM ke active key jika keyId-nya berbeda.
 * Mengembalikan null apabila payload sudah menggunakan targetKeyId (idempoten).
 */
export function rotateEncryptedPayload(
  payload: unknown,
  aad: string,
  targetKeyId: string,
): { rotated: false } | { rotated: true; payload: EncryptedPayload } {
  const existing = payload as EncryptedPayload;
  if (existing && typeof existing === "object" && existing.keyId === targetKeyId) {
    return { rotated: false };
  }

  // Dekripsi menggunakan keyId asal (atau legacy-v1 jika keyId belum ada)
  const plaintext = decryptData(payload, aad);

  // Enkripsi ulang menggunakan active key
  const reencrypted = encryptData(plaintext, aad);
  if (reencrypted.keyId !== targetKeyId) {
    throw new Error("Kunci aktif berubah saat proses rotasi berlangsung.");
  }

  // Verifikasi dekripsi ulang menghasilkan plaintext yang identik
  const verified = decryptData(reencrypted, aad);
  if (verified !== plaintext) {
    throw new Error("Verifikasi hasil re-enkripsi gagal: plaintext tidak identik.");
  }

  return { rotated: true, payload: reencrypted };
}

/**
 * Menjalankan rotasi kunci untuk seluruh kolom *_enc pada Assessment dan Finding.
 */
export async function runKeyRotation(
  dbClient: RotationDbClient = prisma as unknown as RotationDbClient,
): Promise<RotationReport> {
  const activeKey = getActiveEncryptionKey();
  const targetKeyId = activeKey.keyId;

  const failedIds: RotationReport["failedIds"] = [];

  // 1. Assessment
  const assessments = await dbClient.assessment.findMany();
  const assessmentSummary: RotationModelSummary = {
    total: assessments.length,
    alreadyCurrent: 0,
    rotated: 0,
    skippedEmpty: 0,
    failed: 0,
  };

  for (const row of assessments) {
    const id = String(row.id);
    try {
      const updateData: Record<string, unknown> = {};
      let hasEncryptedField = false;

      for (const encField of ASSESSMENT_ENC_FIELDS) {
        const value = row[encField];
        if (value === null || value === undefined) continue;
        hasEncryptedField = true;

        const fieldName = encField.replace(/_enc$/, "");
        const result = rotateEncryptedPayload(
          value,
          buildAssessmentAad(id, fieldName),
          targetKeyId,
        );
        if (result.rotated) {
          updateData[encField] = result.payload;
        }
      }

      if (!hasEncryptedField) {
        assessmentSummary.skippedEmpty++;
      } else if (Object.keys(updateData).length === 0) {
        assessmentSummary.alreadyCurrent++;
      } else {
        await dbClient.assessment.update({
          where: { id },
          data: updateData,
        });
        assessmentSummary.rotated++;
      }
    } catch {
      assessmentSummary.failed++;
      failedIds.push({
        type: "Assessment",
        id,
        reason: "Gagal mendekripsi atau mengenkripsi ulang record.",
      });
    }
  }

  // 2. Finding
  const findings = await dbClient.finding.findMany();
  const findingSummary: RotationModelSummary = {
    total: findings.length,
    alreadyCurrent: 0,
    rotated: 0,
    skippedEmpty: 0,
    failed: 0,
  };

  for (const row of findings) {
    const id = String(row.id);
    const assessmentId = String(row.assessmentId);
    try {
      const updateData: Record<string, unknown> = {};
      let hasEncryptedField = false;

      for (const encField of FINDING_ENC_FIELDS) {
        const value = row[encField];
        if (value === null || value === undefined) continue;
        hasEncryptedField = true;

        const fieldName = encField.replace(/_enc$/, "");
        const result = rotateEncryptedPayload(
          value,
          buildFindingAad(assessmentId, id, fieldName),
          targetKeyId,
        );
        if (result.rotated) {
          updateData[encField] = result.payload;
        }
      }

      if (!hasEncryptedField) {
        findingSummary.skippedEmpty++;
      } else if (Object.keys(updateData).length === 0) {
        findingSummary.alreadyCurrent++;
      } else {
        await dbClient.finding.update({
          where: { id },
          data: updateData,
        });
        findingSummary.rotated++;
      }
    } catch {
      findingSummary.failed++;
      failedIds.push({
        type: "Finding",
        id,
        reason: "Gagal mendekripsi atau mengenkripsi ulang record.",
      });
    }
  }

  return {
    targetKeyId,
    assessment: assessmentSummary,
    finding: findingSummary,
    failedIds,
  };
}

function isMainModule(metaUrl: string, argv1 = process.argv[1]): boolean {
  if (process.env.VITEST || !argv1) return false;
  try {
    const current = resolve(fileURLToPath(metaUrl));
    const invoked = resolve(argv1);
    return process.platform === "win32"
      ? current.toLowerCase() === invoked.toLowerCase()
      : current === invoked;
  } catch {
    return false;
  }
}

if (isMainModule(import.meta.url)) {
  runKeyRotation()
    .then((report) => {
      console.log(`Rotasi kunci selesai ke targetKeyId: ${report.targetKeyId}`);
      console.log("Assessment:", report.assessment);
      console.log("Finding   :", report.finding);
      if (report.failedIds.length > 0) {
        console.error("Record gagal:", report.failedIds);
        process.exit(1);
      }
    })
    .catch(() => {
      console.error("Rotasi kunci gagal dijalankan.");
      process.exit(1);
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}
