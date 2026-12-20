
import { Suspense } from 'react';
import { notFound, redirect } from 'next/navigation';

import { prisma } from '@/lib/prisma';
import {
  bolehBacaAssessment,
  bolehTandaTanganLaporan,
  wajibSesiAction,
} from '@/lib/rbac';
import {
  decryptAssessmentFields,
  decryptFindingFields,
} from '@/lib/assessment-crypto';
import {
  isSigningConfigured,
  verifyReportSignature,
} from '@/lib/signature';

import type {
  Assessment,
  RiskLevel,
  SecurityProtocol,
  ProtectionStatus,
  FirmwareStatus,
} from '@/types/assessment';

import ReportDetailClient from './ReportDetailClient';
import FindingManager from '@/components/assessment/FindingManager';
import NvdCveLookup from '@/components/assessment/NvdCveLookup';

interface ReportPageProps {
  params: Promise<{ id: string }>;
}

export default function ReportDetailPage({ params }: ReportPageProps) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-slate-50">
          <p className="text-sm text-slate-600">
            Loading assessment report...
          </p>
        </div>
      }
    >
      <ReportDetailData params={params} />
    </Suspense>
  );
}

async function ReportDetailData({ params }: ReportPageProps) {
  const pengguna = await wajibSesiAction();
  if (!pengguna) {
    redirect('/login');
  }

  const { id } = await params;

  const uuidRegex =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  if (!uuidRegex.test(id)) {
    notFound();
  }

  const databaseAssessment = await prisma.assessment.findUnique({
    where: { id },
    include: {
      findings: {
        orderBy: {
          title: 'asc',
        },
      },
    },
  });

  if (!databaseAssessment) {
    notFound();
  }

  if (!bolehBacaAssessment(pengguna, databaseAssessment.pemilikId)) {
    notFound();
  }

  const dec = decryptAssessmentFields(databaseAssessment);

  const decryptedFindings = databaseAssessment.findings.map((finding) => {
    const decF = decryptFindingFields({
      ...finding,
      assessmentId: databaseAssessment.id,
    });
    return {
      id: finding.id,
      title: decF.title,
      description: decF.description,
      severity: finding.severity,
      isManual: finding.isManual,
    };
  });

  const signatureStatus = verifyReportSignature(
    {
      id: databaseAssessment.id,
      ssid: dec.ssid,
      securityProtocol: dec.securityProtocol,
      passwordProtection: dec.passwordProtection,
      wpsEnabled: dec.wpsEnabled,
      firmwareStatus: dec.firmwareStatus,
      notes: dec.notes,
      riskLevel: databaseAssessment.riskLevel,
      summary: dec.summary,
      recommendations: dec.recommendations,
      findings: decryptedFindings.map((f) => ({
        title: f.title,
        description: f.description,
        severity: f.severity,
        isManual: f.isManual,
      })),
      createdAt: databaseAssessment.createdAt.toISOString(),
    },
    {
      signature: databaseAssessment.signature,
      signatureAlgorithm: databaseAssessment.signatureAlgorithm,
      signatureKeyId: databaseAssessment.signatureKeyId,
      signedAt: databaseAssessment.signedAt,
    },
  );

  const canSign = bolehTandaTanganLaporan(
    pengguna,
    databaseAssessment.pemilikId,
  );
  const signingConfigured = isSigningConfigured();

  const assessment: Assessment = {
    id: databaseAssessment.id,
    ssid: dec.ssid,
    securityProtocol: dec.securityProtocol as SecurityProtocol,
    passwordProtection: dec.passwordProtection as ProtectionStatus,
    wpsEnabled: dec.wpsEnabled as ProtectionStatus,
    firmwareStatus: dec.firmwareStatus as FirmwareStatus,
    notes: dec.notes,
    riskLevel: databaseAssessment.riskLevel as RiskLevel,
    summary: dec.summary,
    recommendations: dec.recommendations,
    findings: decryptedFindings.map((finding) => ({
      title: finding.title,
      description: finding.description,
      severity: finding.severity as RiskLevel,
    })),
    createdAt: databaseAssessment.createdAt.toISOString(),
  };

  const findingRecords = decryptedFindings;

  return (
    <>
      <ReportDetailClient
        assessment={assessment}
        signatureStatus={signatureStatus}
        canSign={canSign}
        signingConfigured={signingConfigured}
      />

      <div className="bg-slate-50 px-4 pb-12">
        <div className="mx-auto max-w-4xl space-y-6">
          <NvdCveLookup />
          <FindingManager
            assessmentId={databaseAssessment.id}
            findings={findingRecords}
          />
        </div>
      </div>
    </>
  );
}
