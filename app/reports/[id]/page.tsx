
import { Suspense } from 'react';
import { notFound, redirect } from 'next/navigation';

import { prisma } from '@/lib/prisma';
import {
  bolehBacaAssessment,
  bolehUbahAssessment,
  wajibSesiAction,
} from '@/lib/rbac';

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

  const assessment: Assessment = {
    id: databaseAssessment.id,
    ssid: databaseAssessment.ssid,
    securityProtocol:
      databaseAssessment.securityProtocol as SecurityProtocol,
    passwordProtection:
      databaseAssessment.passwordProtection as ProtectionStatus,
    wpsEnabled:
      databaseAssessment.wpsEnabled as ProtectionStatus,
    firmwareStatus:
      databaseAssessment.firmwareStatus as FirmwareStatus,
    notes: databaseAssessment.notes,
    riskLevel: databaseAssessment.riskLevel as RiskLevel,
    summary: databaseAssessment.summary,

    recommendations: Array.isArray(databaseAssessment.recommendations)
      ? databaseAssessment.recommendations.filter(
        (value): value is string => typeof value === 'string',
      )
      : [],

    findings: databaseAssessment.findings.map((finding) => ({
      title: finding.title,
      description: finding.description,
      severity: finding.severity as RiskLevel,
    })),

    createdAt: databaseAssessment.createdAt.toISOString(),
  };

  const findingRecords = databaseAssessment.findings.map((finding) => ({
    id: finding.id,
    title: finding.title,
    description: finding.description,
    severity: finding.severity,
    isManual: finding.isManual,
  }));

  return (
    <>
      <ReportDetailClient assessment={assessment} />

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
