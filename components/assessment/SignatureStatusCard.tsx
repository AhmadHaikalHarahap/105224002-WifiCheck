'use client';

import { useState, useTransition } from 'react';
import {
  ShieldCheck,
  ShieldAlert,
  ShieldQuestion,
  KeyRound,
  RefreshCw,
  PenLine,
} from 'lucide-react';
import {
  signReportAction,
  verifyReportAction,
} from '@/app/actions/signatureActions';
import type { SignatureVerificationSummary } from '@/types/assessment';

interface SignatureStatusCardProps {
  assessmentId: string;
  initialStatus: SignatureVerificationSummary;
  canSign: boolean;
  signingConfigured: boolean;
}

export default function SignatureStatusCard({
  assessmentId,
  initialStatus,
  canSign,
  signingConfigured,
}: SignatureStatusCardProps) {
  const [status, setStatus] =
    useState<SignatureVerificationSummary>(initialStatus);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [isPending, startTransition] = useTransition();

  const handleSign = () => {
    setFeedback(null);
    startTransition(async () => {
      const res = await signReportAction(assessmentId);
      if (res.verification) {
        setStatus(res.verification);
      }
      setFeedback({
        type: res.success ? 'success' : 'error',
        message: res.message,
      });
    });
  };

  const handleVerify = () => {
    setFeedback(null);
    startTransition(async () => {
      const res = await verifyReportAction(assessmentId);
      if (res.verification) {
        setStatus(res.verification);
      }
      if (!res.success && res.message) {
        setFeedback({ type: 'error', message: res.message });
      } else if (res.verification?.status === 'valid') {
        setFeedback({
          type: 'success',
          message: 'Verifikasi berhasil: tanda tangan Ed25519 valid dan utuh.',
        });
      } else if (res.verification?.status === 'unsigned') {
        setFeedback({
          type: 'error',
          message: 'Laporan belum memiliki tanda tangan digital.',
        });
      } else {
        setFeedback({
          type: 'error',
          message:
            res.verification?.reason ?? 'Verifikasi tanda tangan tidak valid.',
        });
      }
    });
  };

  const isValid = status.status === 'valid';
  const isUnsigned = status.status === 'unsigned';
  const isKeyMissing = status.status === 'key_not_found';

  const containerClass = isValid
    ? 'border-emerald-200 bg-emerald-50/60 text-emerald-950'
    : isUnsigned
      ? 'border-slate-200 bg-slate-50/80 text-slate-900'
      : 'border-rose-200 bg-rose-50/60 text-rose-950';

  const badgeClass = isValid
    ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
    : isUnsigned
      ? 'bg-slate-200/80 text-slate-700 border-slate-300'
      : 'bg-rose-100 text-rose-800 border-rose-200';

  const badgeLabel = isValid
    ? 'Valid & Terverifikasi'
    : isUnsigned
      ? 'Belum Ditandatangani'
      : isKeyMissing
        ? 'Public Key Tidak Ditemukan'
        : 'Tidak Valid';

  const formattedSignedAt = status.signedAt
    ? new Date(status.signedAt).toLocaleString('id-ID', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : null;

  return (
    <section
      aria-label="Digital Signature Verification Status"
      className={`rounded-xl border p-5 shadow-xs ${containerClass}`}
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3">
          {isValid ? (
            <ShieldCheck
              className="h-6 w-6 text-emerald-600 flex-shrink-0 mt-0.5"
              aria-hidden="true"
            />
          ) : isUnsigned ? (
            <ShieldQuestion
              className="h-6 w-6 text-slate-500 flex-shrink-0 mt-0.5"
              aria-hidden="true"
            />
          ) : (
            <ShieldAlert
              className="h-6 w-6 text-rose-600 flex-shrink-0 mt-0.5"
              aria-hidden="true"
            />
          )}

          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-bold">
                Tanda Tangan Digital Laporan (Ed25519)
              </h2>
              <span
                className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${badgeClass}`}
              >
                {badgeLabel}
              </span>
            </div>

            <p className="text-xs opacity-90 leading-relaxed">
              {isValid
                ? 'Integritas dan keaslian laporan terverifikasi secara kriptografis menggunakan public key server.'
                : status.reason ??
                  'Status tanda tangan digital tidak dapat divalidasi.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleVerify}
            disabled={isPending}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60 transition-colors cursor-pointer"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${isPending ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            Verifikasi Ulang
          </button>

          {canSign && signingConfigured && !isValid && (
            <button
              type="button"
              onClick={handleSign}
              disabled={isPending}
              className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-cyan-800 disabled:opacity-60 transition-colors cursor-pointer"
            >
              <PenLine className="h-3.5 w-3.5" aria-hidden="true" />
              Tandatangani Laporan
            </button>
          )}
        </div>
      </div>

      {/* Metadata Kriptografi */}
      <dl className="mt-4 grid grid-cols-1 gap-3 border-t border-current/10 pt-3 text-xs sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <dt className="font-medium opacity-70">Algoritma</dt>
          <dd className="mt-0.5 font-mono font-semibold">
            {status.algorithm ? status.algorithm.toUpperCase() : '—'}
          </dd>
        </div>

        <div>
          <dt className="flex items-center gap-1 font-medium opacity-70">
            <KeyRound className="h-3 w-3" aria-hidden="true" />
            Key ID
          </dt>
          <dd className="mt-0.5 font-mono font-semibold break-all">
            {status.keyId ?? '—'}
          </dd>
        </div>

        <div>
          <dt className="font-medium opacity-70">Waktu Tanda Tangan</dt>
          <dd className="mt-0.5 font-semibold">
            {formattedSignedAt ?? '—'}
          </dd>
        </div>

        <div>
          <dt className="font-medium opacity-70">Digest Kanonis (SHA-256)</dt>
          <dd
            className="mt-0.5 font-mono font-semibold truncate"
            title={status.payloadDigest}
          >
            {status.payloadDigest
              ? `${status.payloadDigest.slice(0, 16)}…`
              : '—'}
          </dd>
        </div>
      </dl>

      {feedback && (
        <p
          role="status"
          className={`mt-3 rounded-lg border px-3 py-2 text-xs font-medium ${
            feedback.type === 'success'
              ? 'border-emerald-300 bg-emerald-100/70 text-emerald-900'
              : 'border-rose-300 bg-rose-100/70 text-rose-900'
          }`}
        >
          {feedback.message}
        </p>
      )}

      {canSign && !signingConfigured && !isValid && (
        <p className="mt-3 text-xs opacity-75">
          Konfigurasi penandatanganan digital belum aktif di server.
        </p>
      )}
    </section>
  );
}
