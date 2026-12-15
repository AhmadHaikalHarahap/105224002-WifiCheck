'use client';

import { useState } from 'react';
import { Search, ShieldAlert, Info, Loader2 } from 'lucide-react';
import type { NvdLookupResult } from '@/lib/integrations/nvd-cve';

export default function NvdCveLookup() {
  const [vendor, setVendor] = useState('');
  const [model, setModel] = useState('');
  const [firmwareVersion, setFirmwareVersion] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<NvdLookupResult | null>(null);

  async function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        vendor: vendor.trim(),
        model: model.trim(),
        firmwareVersion: firmwareVersion.trim(),
      });
      const res = await fetch(`/api/v1/integrations/nvd?${qs.toString()}`);
      const data = (await res.json()) as NvdLookupResult;
      setResult(data);
    } catch {
      setResult({
        status: 'error',
        query: '',
        cves: [],
        message: 'Gagal menghubungi server untuk pencarian CVE.',
        recommendations: [],
      });
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="rounded-xl border border-card-border bg-card p-6 shadow-xs space-y-4">
      <div>
        <h2 className="text-base font-semibold text-foreground flex items-center gap-2">
          <ShieldAlert className="h-5 w-5 text-primary" aria-hidden="true" />
          Pencarian Kerentanan Perangkat (NVD CVE)
        </h2>
        <p className="text-sm text-muted mt-1">
          Masukkan vendor, model, atau versi firmware router (opsional) untuk memeriksa referensi kerentanan publik di National Vulnerability Database (NVD).
        </p>
      </div>

      <form onSubmit={handleSearch} className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <input
          type="text"
          value={vendor}
          onChange={(e) => setVendor(e.target.value)}
          placeholder="Vendor (mis. TP-Link, MikroTik)"
          className="rounded-lg border border-card-border bg-background px-3 py-2 text-sm text-foreground"
        />
        <input
          type="text"
          value={model}
          onChange={(e) => setModel(e.target.value)}
          placeholder="Model (mis. Archer C6)"
          className="rounded-lg border border-card-border bg-background px-3 py-2 text-sm text-foreground"
        />
        <div className="flex gap-2">
          <input
            type="text"
            value={firmwareVersion}
            onChange={(e) => setFirmwareVersion(e.target.value)}
            placeholder="Versi firmware"
            className="w-full rounded-lg border border-card-border bg-background px-3 py-2 text-sm text-foreground"
          />
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white hover:bg-primary/90 disabled:opacity-60"
          >
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Search className="h-4 w-4" aria-hidden="true" />
            )}
            Cek
          </button>
        </div>
      </form>

      {result && (
        <div className="space-y-3 pt-2">
          <div className="flex items-start gap-2 rounded-lg border border-card-border bg-background p-3 text-sm text-foreground">
            <Info className="h-4 w-4 mt-0.5 text-primary flex-shrink-0" aria-hidden="true" />
            <span>{result.message}</span>
          </div>

          {result.cves.length > 0 && (
            <ul className="space-y-2">
              {result.cves.map((cve) => (
                <li
                  key={cve.id}
                  className="rounded-lg border border-card-border bg-background p-3 text-sm"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-foreground">{cve.id}</span>
                    <span className="rounded bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                      {cve.severity}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-muted line-clamp-3">{cve.description}</p>
                </li>
              ))}
            </ul>
          )}

          {result.recommendations.length > 0 && (
            <div className="rounded-lg bg-cyan-50/60 border border-cyan-200 p-3 text-xs text-cyan-900">
              <p className="font-semibold mb-1">Rekomendasi Tambahan:</p>
              <ul className="list-disc pl-4 space-y-0.5">
                {result.recommendations.map((rec, idx) => (
                  <li key={idx}>{rec}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
