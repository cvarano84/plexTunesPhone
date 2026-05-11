export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { fetchTrackSummaryFromSources } from '@/lib/metadata-sources';

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const trackId = searchParams.get('trackId');

  if (!trackId) {
    return NextResponse.json({ error: 'trackId required' }, { status: 400 });
  }

  try {
    // Check if we already have a cached summary
    const track = await prisma.cachedTrack.findUnique({
      where: { id: trackId },
      select: {
        summary: true,
        summaryCheckedAt: true,
        summaryStatus: true,
        title: true,
        artistName: true,
        albumTitle: true,
      },
    });

    if (!track) {
      return NextResponse.json({ error: 'Track not found' }, { status: 404 });
    }

    // Return cached summary or a previously checked miss.
    if (track.summary?.trim()) {
      if (!track.summaryCheckedAt || track.summaryStatus !== 'found') {
        await prisma.cachedTrack.update({
          where: { id: trackId },
          data: { summaryCheckedAt: new Date(), summaryStatus: 'found', summaryError: null },
        });
      }
      return NextResponse.json({ summary: track.summary });
    }
    if (track.summaryCheckedAt && track.summaryStatus === 'unavailable') {
      return NextResponse.json({ summary: '' });
    }

    const result = await fetchTrackSummaryFromSources(track);
    const checkedAt = new Date();

    const stored = result.status === 'found' ? result.value : null;
    await prisma.cachedTrack.update({
      where: { id: trackId },
      data: {
        summary: stored,
        summaryCheckedAt: checkedAt,
        summaryStatus: result.status,
        summaryError: null,
      },
    });

    return NextResponse.json({ summary: stored ?? '' });
  } catch (err: any) {
    console.error('Summary fetch error:', err?.message);
    if (trackId) {
      await prisma.cachedTrack.update({
        where: { id: trackId },
        data: {
          summaryCheckedAt: new Date(),
          summaryStatus: 'error',
          summaryError: err?.message ?? 'Unknown summary error',
        },
      }).catch(() => null);
    }
    return NextResponse.json({ summary: '' });
  }
}
