import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient, Prisma } from '../lib/generated/prisma/client';

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error('DATABASE_URL belum diatur.');
}

const adapter = new PrismaPg({ connectionString });
const prisma = new PrismaClient({ adapter });

async function main() {
  const assessments = [
    {
      id: '11111111-1111-4111-8111-111111111111',
      ssid: 'WiFi Kost Aman',
      securityProtocol: 'wpa2',
      passwordProtection: 'enabled',
      wpsEnabled: 'disabled',
      firmwareStatus: 'up-to-date',
      notes: 'Data contoh jaringan kost dengan konfigurasi aman dan temuan audit manual.',
      riskLevel: 'low',
      summary: 'Konfigurasi WiFi memiliki tingkat keamanan relatif baik.',
      recommendations: [
        'Pertahankan penggunaan password WiFi yang kuat.',
        'Periksa pembaruan firmware router secara berkala.',
      ] as Prisma.InputJsonValue,
      findings: [
        {
          title: 'WPS telah dinonaktifkan',
          description:
            'WPS tidak aktif sehingga mengurangi risiko serangan brute-force PIN.',
          severity: 'low',
          isManual: false,
        },
        {
          title: 'Router ditempatkan di ruang terbuka lorong lantai 1',
          description:
            'Temuan audit fisik manual: tombol reset fisik router dapat dijangkau penghuni maupun tamu.',
          severity: 'medium',
          isManual: true,
        },
      ],
    },
    {
      id: '22222222-2222-4222-8222-222222222222',
      ssid: 'WiFi Kost Testing',
      securityProtocol: 'wpa2',
      passwordProtection: 'enabled',
      wpsEnabled: 'enabled',
      firmwareStatus: 'outdated',
      notes: 'Data contoh dengan beberapa konfigurasi yang perlu diperbaiki.',
      riskLevel: 'high',
      summary: 'Konfigurasi WiFi memiliki beberapa risiko keamanan.',
      recommendations: [
        'Nonaktifkan fitur WPS.',
        'Perbarui firmware router ke versi terbaru.',
        'Gunakan password yang kuat dan unik.',
      ] as Prisma.InputJsonValue,
      findings: [
        {
          title: 'WPS masih aktif',
          description:
            'WPS yang aktif dapat meningkatkan risiko akses tidak sah melalui PIN.',
          severity: 'medium',
          isManual: false,
        },
        {
          title: 'Firmware router sudah usang',
          description:
            'Firmware lama berpotensi memiliki kerentanan keamanan yang telah dipublikasikan.',
          severity: 'high',
          isManual: false,
        },
        {
          title: 'Kredensial panel admin router masih standar pabrikan',
          description:
            'Temuan manual: halaman administrasi 192.168.0.1 masih memakai pasangan akun bawaan.',
          severity: 'high',
          isManual: true,
        },
      ],
    },
    {
      id: '33333333-3333-4333-8333-333333333333',
      ssid: 'Lab Riset Kampus 5G',
      securityProtocol: 'wpa3',
      passwordProtection: 'enabled',
      wpsEnabled: 'disabled',
      firmwareStatus: 'up-to-date',
      notes: 'Jaringan laboratorium menggunakan enkripsi WPA3 terbaru.',
      riskLevel: 'low',
      summary:
        'This network configuration follows good security practices. The current settings provide a reasonable level of protection against common threats.',
      recommendations: [
        'Continue to monitor your network security and keep your router firmware updated.',
      ] as Prisma.InputJsonValue,
      findings: [
        {
          title: 'WPA3 Encryption',
          description:
            'WPA3 is the latest and most secure Wi-Fi encryption standard. Good choice!',
          severity: 'low',
          isManual: false,
        },
      ],
    },
    {
      id: '44444444-4444-4444-8444-444444444444',
      ssid: 'Cafe Publik Gratis',
      securityProtocol: 'open',
      passwordProtection: 'disabled',
      wpsEnabled: 'disabled',
      firmwareStatus: 'unknown',
      notes: 'Hotspot publik kafe tanpa enkripsi.',
      riskLevel: 'high',
      summary:
        'This network configuration has significant security weaknesses that should be addressed immediately. The current settings leave the network vulnerable to common attacks.',
      recommendations: [
        'Enable WPA3 or WPA2 encryption on your router immediately.',
        'Enable password protection with a strong, unique password.',
      ] as Prisma.InputJsonValue,
      findings: [
        {
          title: 'Open Network (No Encryption)',
          description:
            'This network has no encryption. All traffic can be intercepted by anyone within range.',
          severity: 'high',
          isManual: false,
        },
      ],
    },
    {
      id: '55555555-5555-4555-8555-555555555555',
      ssid: 'Gudang Lama WEP',
      securityProtocol: 'wep',
      passwordProtection: 'enabled',
      wpsEnabled: 'unknown',
      firmwareStatus: 'outdated',
      notes: 'Perangkat access point lawas di ruang arsip.',
      riskLevel: 'high',
      summary:
        'This network configuration has significant security weaknesses that should be addressed immediately. The current settings leave the network vulnerable to common attacks.',
      recommendations: [
        'Upgrade from WEP to WPA3 or WPA2 encryption.',
        'Update your router firmware to the latest version available from the manufacturer.',
      ] as Prisma.InputJsonValue,
      findings: [
        {
          title: 'WEP Encryption (Deprecated)',
          description:
            'WEP encryption has known vulnerabilities and can be cracked in minutes using widely available tools.',
          severity: 'high',
          isManual: false,
        },
      ],
    },
  ];

  for (const item of assessments) {
    const { findings, ...assessmentData } = item;

    await prisma.assessment.upsert({
      where: { id: item.id },
      create: {
        ...assessmentData,
        findings: {
          create: findings,
        },
      },
      update: {
        ...assessmentData,
        findings: {
          deleteMany: {},
          create: findings,
        },
      },
    });
  }

  console.log('Seed data (5 assessment contoh beserta finding) berhasil dimasukkan.');
}

main()
  .catch((error) => {
    console.error('Gagal menjalankan seed data:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
