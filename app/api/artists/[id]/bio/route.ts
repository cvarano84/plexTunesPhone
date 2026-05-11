export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { fetchArtistBioFromSources } from '@/lib/metadata-sources';

// Fetch artist bio from Plex, Wikipedia via LLM, or cache
export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const artistId = params?.id ?? '';
    const artist = await prisma.cachedArtist.findUnique({
      where: { id: artistId },
      select: { id: true, name: true, summary: true, ratingKey: true, bioCheckedAt: true, bioStatus: true },
    });
    if (!artist) return NextResponse.json({ error: 'Not found' }, { status: 404 });

    if (artist.summary?.trim()) {
      if (!artist.bioCheckedAt || artist.bioStatus !== 'found') {
        await prisma.cachedArtist.update({
          where: { id: artistId },
          data: { bioCheckedAt: new Date(), bioStatus: 'found', bioError: null },
        });
      }
      return NextResponse.json({ bio: artist.summary, cached: true });
    }
    if (artist.bioCheckedAt && artist.bioStatus === 'unavailable') {
      return NextResponse.json({ bio: null, cached: true });
    }

    const result = await fetchArtistBioFromSources(artist);
    const bio = result.status === 'found' ? result.value : null;
    await prisma.cachedArtist.update({
      where: { id: artistId },
      data: {
        summary: bio,
        bioCheckedAt: new Date(),
        bioStatus: result.status,
        bioError: null,
      },
    });

    return NextResponse.json({ bio, cached: false });
  } catch (e: any) {
    console.error('Artist bio error:', e?.message);
    const artistId = params?.id ?? '';
    if (artistId) {
      await prisma.cachedArtist.update({
        where: { id: artistId },
        data: {
          bioCheckedAt: new Date(),
          bioStatus: 'error',
          bioError: e?.message ?? 'Unknown bio error',
        },
      }).catch(() => null);
    }
    return NextResponse.json({ error: 'Failed' }, { status: 500 });
  }
}
