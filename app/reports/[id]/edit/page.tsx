
import { Suspense } from 'react';
import { notFound, redirect } from 'next/navigation';

import { prisma } from '@/lib/prisma';
import { bolehUbahAssessment, wajibSesiAction } from '@/lib/rbac';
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

import EditAssessmentForm from '@/components/assessment/EditAssessmentForm';

interface EditPageProps {
    params: Promise<{ id: string }>;
}

export default function EditAssessmentPage({ params }: EditPageProps) {
    return (
        <Suspense
            fallback={
                <div className="flex min-h-screen items-center justify-center">
                    <p className="text-sm text-slate-600">Loading assessment...</p>
                </div>
            }
        >
            <EditAssessmentData params={params} />
        </Suspense>
    );
}

async function EditAssessmentData({ params }: EditPageProps) {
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

    const item = await prisma.assessment.findUnique({
        where: { id },
        include: { findings: true },
    });

    if (!item) {
        notFound();
    }

    if (!bolehUbahAssessment(pengguna, item.pemilikId)) {
        redirect(`/reports/${id}`);
    }

    const dec = decryptAssessmentFields(item);

    const assessment: Assessment = {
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

    return (
        <main className="min-h-screen bg-slate-50 px-4 py-10">
            <div className="mx-auto max-w-3xl space-y-6">
                <div>
                    <p className="text-sm font-medium text-cyan-700">
                        WiFi Check / Assessment
                    </p>
                    <h1 className="mt-2 text-2xl font-bold text-slate-900">
                        Edit Assessment
                    </h1>
                    <p className="mt-2 text-sm text-slate-600">
                        Perbarui informasi konfigurasi keamanan jaringan Wi-Fi.
                    </p>
                </div>

                <EditAssessmentForm assessment={assessment} />
            </div>
        </main>
    );
}
