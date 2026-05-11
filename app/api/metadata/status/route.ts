export const dynamic = "force-dynamic";

import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';

export async function GET() {
  try {
    const [
      totalTracks,
      totalArtists,
      totalAlbums,
      checkedPopularity,
      withPopularity,
      checkedSummary,
      foundSummary,
      unavailableSummary,
      errorSummary,
      checkedBillboard,
      foundBillboard,
      syncStatus,
    ] = await Promise.all([
      prisma.cachedTrack.count(),
      prisma.cachedArtist.count(),
      prisma.cachedAlbum.count(),
      prisma.cachedTrack.count({ where: { spotifyChecked: true } }),
      prisma.cachedTrack.count({ where: { popularity: { not: null } } }),
      prisma.cachedTrack.count({ where: { OR: [{ summaryCheckedAt: { not: null } }, { summary: { not: null } }] } }),
      prisma.cachedTrack.count({ where: { AND: [{ summary: { not: null } }, { summary: { not: '' } }] } }),
      prisma.cachedTrack.count({ where: { summaryStatus: 'unavailable' } }),
      prisma.cachedTrack.count({ where: { summaryStatus: 'error' } }),
      prisma.cachedTrack.count({ where: { billboardCheckedAt: { not: null } } }),
      prisma.cachedTrack.count({ where: { OR: [{ billboardPeak: { not: null } }, { billboardWeeks: { not: null } }] } }),
      prisma.librarySyncStatus.findUnique({ where: { id: 'default' } }),
    ]);

    const [checkedArtistBio, foundArtistBio, unavailableArtistBio, errorArtistBio] = await Promise.all([
      prisma.cachedArtist.count({ where: { OR: [{ bioCheckedAt: { not: null } }, { summary: { not: null } }] } }),
      prisma.cachedArtist.count({ where: { AND: [{ summary: { not: null } }, { summary: { not: '' } }] } }),
      prisma.cachedArtist.count({ where: { bioStatus: 'unavailable' } }),
      prisma.cachedArtist.count({ where: { bioStatus: 'error' } }),
    ]);

    const pct = (value: number, total: number) => total > 0 ? Math.round((value / total) * 100) : 0;

    return NextResponse.json({
      library: {
        totalTracks,
        totalArtists,
        totalAlbums,
        lastSync: syncStatus?.lastSyncAt ?? null,
        syncInProgress: syncStatus?.syncInProgress ?? false,
      },
      metadata: {
        popularity: {
          checked: checkedPopularity,
          found: withPopularity,
          filled: checkedPopularity,
          total: totalTracks,
          pct: pct(checkedPopularity, totalTracks),
          pctFound: pct(withPopularity, totalTracks),
        },
        trackSummary: {
          checked: checkedSummary,
          found: foundSummary,
          unavailable: unavailableSummary,
          error: errorSummary,
          filled: checkedSummary,
          total: totalTracks,
          pct: pct(checkedSummary, totalTracks),
          pctFound: pct(foundSummary, totalTracks),
        },
        billboard: {
          checked: checkedBillboard,
          found: foundBillboard,
          filled: checkedBillboard,
          total: totalTracks,
          pct: pct(checkedBillboard, totalTracks),
          pctFound: pct(foundBillboard, totalTracks),
        },
        artistBio: {
          checked: checkedArtistBio,
          found: foundArtistBio,
          unavailable: unavailableArtistBio,
          error: errorArtistBio,
          filled: checkedArtistBio,
          total: totalArtists,
          pct: pct(checkedArtistBio, totalArtists),
          pctFound: pct(foundArtistBio, totalArtists),
        },
      },
    });
  } catch (e: any) {
    console.error('Metadata status error:', e?.message);
    return NextResponse.json({ error: 'Failed' }, { status: 500 });
  }
}
