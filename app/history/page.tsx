import { Suspense } from 'react';
import { daftarAssessmentPublik } from '@/lib/layanan/assessment';
import HistoryContent from '@/components/assessment/HistoryContent';
import KartuCuaca from '@/components/KartuCuaca';

export default async function HistoryPage() {
  const { items, diambilPada } = await daftarAssessmentPublik();

  const waktuWib = new Date(diambilPada).toLocaleTimeString('id-ID', {
    timeZone: 'Asia/Jakarta',
  });

  return (
    <HistoryContent
      assessments={items}
      waktuDiambil={waktuWib}
      kartuCuaca={
        <Suspense
          fallback={
            <p className="text-xs text-slate-500">Memuat suhu kampus…</p>
          }
        >
          <KartuCuaca />
        </Suspense>
      }
    />
  );
}
