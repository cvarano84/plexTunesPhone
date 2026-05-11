export const dynamic = "force-dynamic";

import { prisma } from '@/lib/db';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';

export default async function HomePage() {
  let isConfigured = false;
  try {
    const config = await prisma.plexConfig.findUnique({ where: { id: 'default' } });
    isConfigured = !!config;
  } catch {
    isConfigured = false;
  }

  if (isConfigured) {
    const ua = headers().get('user-agent') ?? '';
    const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
    redirect(isMobile ? '/mobile' : '/jukebox');
  } else {
    redirect('/setup');
  }
}
