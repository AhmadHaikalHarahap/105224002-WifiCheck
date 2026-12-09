import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { prisma } from "@/lib/prisma";
import type {
  Assessment,
  FirmwareStatus,
  ProtectionStatus,
  RiskLevel,
  SecurityProtocol,
} from "@/types/assessment";

export type DaftarAssessmentPublikResult = {
  items: Assessment[];
  diambilPada: string;
};

/**
 * Mengambil daftar seluruh Assessment beserta temuan untuk tampilan publik/katalog
 * dengan caching tingkat data ("use cache") dan tag "assessment".
 */
export async function daftarAssessmentPublik(): Promise<DaftarAssessmentPublikResult> {
  "use cache";
  cacheLife("hours");
  cacheTag("assessment");

  const rows = await prisma.assessment.findMany({
    include: {
      findings: true,
    },
    orderBy: {
      id: "asc",
    },
  });

  const items: Assessment[] = rows.map((item) => ({
    id: item.id,
    ssid: item.ssid,
    securityProtocol: item.securityProtocol as SecurityProtocol,
    passwordProtection: item.passwordProtection as ProtectionStatus,
    wpsEnabled: item.wpsEnabled as ProtectionStatus,
    firmwareStatus: item.firmwareStatus as FirmwareStatus,
    notes: item.notes,
    riskLevel: item.riskLevel as RiskLevel,
    summary: item.summary,
    recommendations: Array.isArray(item.recommendations)
      ? item.recommendations.filter(
          (value): value is string => typeof value === "string",
        )
      : [],
    findings: item.findings.map((finding) => ({
      title: finding.title,
      description: finding.description,
      severity: finding.severity as RiskLevel,
    })),
    createdAt: item.createdAt.toISOString(),
  }));

  return {
    items,
    diambilPada: new Date().toISOString(),
  };
}
