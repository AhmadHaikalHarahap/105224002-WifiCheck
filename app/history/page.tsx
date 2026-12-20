
import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { filterKepemilikanAssessment, wajibSesiAction } from '@/lib/rbac';
import {
  decryptAssessmentFields,
  decryptFindingFields,
} from '@/lib/assessment-crypto';
import type {
  Assessment,
  RiskLevel,
  SecurityProtocol,
  ProtectionStatus,
  FirmwareStatus,
} from '@/types/assessment';
import HistoryContent from '@/components/assessment/HistoryContent';

export default function HistoryPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-slate-50">
          <p className="text-sm text-slate-600">
            Loading assessment history...
          </p>
        </div>
      }
    >
      <HistoryData />
    </Suspense>
  );
}

async function HistoryData() {
  const pengguna = await wajibSesiAction();
  if (!pengguna) {
    redirect('/login');
  }

  const databaseAssessments = await prisma.assessment.findMany({
    where: filterKepemilikanAssessment(pengguna),
    include: {
      findings: true,
    },
    orderBy: {
      createdAt: 'desc',
    },
  });

  const assessments: Assessment[] = databaseAssessments.map((item) => {
    const dec = decryptAssessmentFields(item);
    return {
      id: item.id,
      ssid: dec.ssid,
      securityProtocol: dec.securityProtocol as SecurityProtocol,
      passwordProtection: dec.passwordProtection as ProtectionStatus,
      wpsEnabled: dec.wpsEnabled as ProtectionStatus,
      firmwareStatus: dec.firmwareStatus as FirmwareStatus,
      notes: dec.notes,
      riskLevel: item.riskLevel as RiskLevel,
      summary: dec.summary,
      recommendations: dec.recommendations,
      findings: item.findings.map((finding) => {
        const decF = decryptFindingFields({
          ...finding,
          assessmentId: item.id,
        });
        return {
          title: decF.title,
          description: decF.description,
          severity: finding.severity as RiskLevel,
        };
      }),
      createdAt: item.createdAt.toISOString(),
    };
  });

  return <HistoryContent assessments={assessments} />;
}
