export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import {
  buildBillboardIndex,
  fetchArtistBioFromSources,
  fetchTrackSummaryFromSources,
  normalizeBillboardKey,
} from '@/lib/metadata-sources';

type ScrapeMode = 'all' | 'failedOnly' | 'resetAndRun';

let scrapeInProgress = false;

const JOB_ID = 'default';

function isMode(value: unknown): value is ScrapeMode {
  return value === 'all' || value === 'failedOnly' || value === 'resetAndRun';
}

async function getJob() {
  return prisma.metadataScrapeJob.upsert({
    where: { id: JOB_ID },
    create: { id: JOB_ID },
    update: {},
  });
}

async function updateJob(data: any) {
  return prisma.metadataScrapeJob.update({
    where: { id: JOB_ID },
    data,
  });
}

async function shouldStop() {
  const job = await prisma.metadataScrapeJob.findUnique({
    where: { id: JOB_ID },
    select: { stopRequested: true },
  });
  return !!job?.stopRequested;
}

async function finishIfStopped() {
  if (!(await shouldStop())) return false;

  await updateJob({
    status: 'stopped',
    current: 'Stopped after current item. Completed data was saved.',
    finishedAt: new Date(),
  });
  return true;
}

async function backfillExistingMetadata() {
  const now = new Date();
  await Promise.all([
    prisma.cachedTrack.updateMany({
      where: { AND: [{ summary: { not: null } }, { summary: { not: '' } }, { OR: [{ summaryCheckedAt: null }, { summaryStatus: 'pending' }] }] },
      data: { summaryStatus: 'found', summaryCheckedAt: now, summaryError: null },
    }),
    prisma.cachedTrack.updateMany({
      where: { AND: [{ summary: '' }, { OR: [{ summaryCheckedAt: null }, { summaryStatus: 'pending' }] }] },
      data: { summary: null, summaryStatus: 'unavailable', summaryCheckedAt: now, summaryError: null },
    }),
    prisma.cachedArtist.updateMany({
      where: { AND: [{ summary: { not: null } }, { summary: { not: '' } }, { OR: [{ bioCheckedAt: null }, { bioStatus: 'pending' }] }] },
      data: { bioStatus: 'found', bioCheckedAt: now, bioError: null },
    }),
    prisma.cachedArtist.updateMany({
      where: { AND: [{ summary: '' }, { OR: [{ bioCheckedAt: null }, { bioStatus: 'pending' }] }] },
      data: { summary: null, bioStatus: 'unavailable', bioCheckedAt: now, bioError: null },
    }),
  ]);
}

async function resetMetadataChecks() {
  await Promise.all([
    prisma.cachedTrack.updateMany({
      data: {
        summary: null,
        summaryCheckedAt: null,
        summaryStatus: 'pending',
        summaryError: null,
        billboardPeak: null,
        billboardWeeks: null,
        billboardCheckedAt: null,
      },
    }),
    prisma.cachedArtist.updateMany({
      data: {
        summary: null,
        bioCheckedAt: null,
        bioStatus: 'pending',
        bioError: null,
      },
    }),
  ]);
}

export async function GET() {
  const job = await getJob();
  return NextResponse.json({
    inProgress: job.status === 'running' || scrapeInProgress,
    ...job,
  });
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));

  if (body?.action === 'stop') {
    const job = await getJob();
    if (job.status !== 'running' && !scrapeInProgress) {
      return NextResponse.json({ message: 'No scrape is currently running.', ...job });
    }
    if (!scrapeInProgress) {
      const stopped = await updateJob({
        status: 'stopped',
        stopRequested: false,
        current: 'Stopped. No active worker was attached to this job.',
        finishedAt: new Date(),
      });
      return NextResponse.json({ message: 'Stopped stale metadata job.', ...stopped });
    }

    const updated = await updateJob({
      stopRequested: true,
      current: 'Stopping after current item...',
    });
    return NextResponse.json({ message: 'Stopping after current item. Completed data is saved.', ...updated });
  }

  if (scrapeInProgress) {
    const job = await getJob();
    return NextResponse.json({ error: 'Scrape already in progress', ...job }, { status: 409 });
  }

  const mode: ScrapeMode = isMode(body?.mode) ? body.mode : 'all';
  scrapeInProgress = true;

  await updateJob({
    status: 'running',
    mode,
    phase: 'starting',
    processed: 0,
    total: 0,
    current: '',
    stopRequested: false,
    phasesCompleted: [],
    lastError: null,
    startedAt: new Date(),
    finishedAt: null,
  });

  runScrape(mode).finally(() => {
    scrapeInProgress = false;
  });

  return NextResponse.json({ message: 'Metadata scrape started', mode });
}

async function runScrape(mode: ScrapeMode) {
  try {
    if (mode === 'resetAndRun') {
      await updateJob({ phase: 'reset', current: 'Resetting metadata checks...' });
      await resetMetadataChecks();
    } else {
      await backfillExistingMetadata();
    }

    if (mode !== 'failedOnly') {
      try {
        await runBillboardPhase();
      } catch (e: any) {
        await updateJob({
          lastError: e?.message ?? 'Billboard phase failed',
          current: 'Billboard data could not be checked; continuing with other metadata.',
        });
      }
      if (await finishIfStopped()) return;
    }

    await runArtistBioPhase(mode);
    if (await finishIfStopped()) return;

    await runTrackSummaryPhase(mode);
    if (await finishIfStopped()) return;

    await updateJob({
      status: 'done',
      phase: 'done',
      current: '',
      stopRequested: false,
      finishedAt: new Date(),
    });
  } catch (e: any) {
    console.error('Background scrape error:', e?.message);
    await updateJob({
      status: 'error',
      phase: 'error',
      current: e?.message ?? 'Unknown error',
      lastError: e?.message ?? 'Unknown error',
      stopRequested: false,
      finishedAt: new Date(),
    }).catch(() => null);
  }
}

async function runBillboardPhase() {
  await updateJob({
    phase: 'billboard',
    current: 'Downloading Billboard Hot 100 index...',
    processed: 0,
    total: await prisma.cachedTrack.count({ where: { billboardCheckedAt: null } }),
  });

  const billboardIndex = await buildBillboardIndex();
  const batchSize = 100;
  let processed = 0;

  while (true) {
    if (await finishIfStopped()) return;

    const batch = await prisma.cachedTrack.findMany({
      where: { billboardCheckedAt: null },
      take: batchSize,
      select: { id: true, title: true, artistName: true },
    });
    if (batch.length === 0) break;

    await Promise.all(batch.map((track) => {
      const match = billboardIndex.get(normalizeBillboardKey(track.title, track.artistName ?? ''));
      return prisma.cachedTrack.update({
        where: { id: track.id },
        data: {
          billboardPeak: match?.peak ?? null,
          billboardWeeks: match?.weeks ?? null,
          billboardCheckedAt: new Date(),
        },
      });
    }));

    processed += batch.length;
    await updateJob({
      processed,
      current: `Checked ${processed} Billboard records`,
    });
  }

  const job = await getJob();
  await updateJob({ phasesCompleted: [...job.phasesCompleted, 'billboard'] });
}

async function runArtistBioPhase(mode: ScrapeMode) {
  const where: any = mode === 'failedOnly'
    ? { bioStatus: 'error' }
    : { OR: [{ bioCheckedAt: null }, { bioStatus: 'pending' }] };

  const total = await prisma.cachedArtist.count({ where });
  await updateJob({ phase: 'bios', processed: 0, total, current: total ? 'Checking artist bios...' : 'Artist bios already checked' });

  const batchSize = 50;
  let processed = 0;

  while (true) {
    if (await finishIfStopped()) return;

    const artists = await prisma.cachedArtist.findMany({
      where,
      take: batchSize,
      select: { id: true, name: true, ratingKey: true, summary: true },
      orderBy: { name: 'asc' },
    });
    if (artists.length === 0) break;

    for (const artist of artists) {
      if (await finishIfStopped()) return;

      await updateJob({ current: artist.name });
      try {
        const result = await fetchArtistBioFromSources(artist);
        await prisma.cachedArtist.update({
          where: { id: artist.id },
          data: {
            summary: result.status === 'found' ? result.value : null,
            bioCheckedAt: new Date(),
            bioStatus: result.status,
            bioError: null,
          },
        });
      } catch (e: any) {
        await prisma.cachedArtist.update({
          where: { id: artist.id },
          data: {
            bioCheckedAt: new Date(),
            bioStatus: 'error',
            bioError: e?.message ?? 'Unknown bio error',
          },
        });
      }

      processed++;
      await updateJob({ processed });
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }

  const job = await getJob();
  await updateJob({ phasesCompleted: [...job.phasesCompleted, 'bios'] });
}

async function runTrackSummaryPhase(mode: ScrapeMode) {
  const where: any = mode === 'failedOnly'
    ? { summaryStatus: 'error' }
    : { OR: [{ summaryCheckedAt: null }, { summaryStatus: 'pending' }] };

  const total = await prisma.cachedTrack.count({ where });
  await updateJob({ phase: 'summaries', processed: 0, total, current: total ? 'Checking track summaries...' : 'Track summaries already checked' });

  const batchSize = 50;
  let processed = 0;

  while (true) {
    if (await finishIfStopped()) return;

    const tracks = await prisma.cachedTrack.findMany({
      where,
      take: batchSize,
      select: { id: true, title: true, artistName: true, albumTitle: true, summary: true },
      orderBy: [{ artistName: 'asc' }, { title: 'asc' }],
    });
    if (tracks.length === 0) break;

    for (const track of tracks) {
      if (await finishIfStopped()) return;

      await updateJob({ current: `${track.artistName ?? 'Unknown Artist'} - ${track.title}` });
      try {
        const result = await fetchTrackSummaryFromSources(track);
        await prisma.cachedTrack.update({
          where: { id: track.id },
          data: {
            summary: result.status === 'found' ? result.value : null,
            summaryCheckedAt: new Date(),
            summaryStatus: result.status,
            summaryError: null,
          },
        });
      } catch (e: any) {
        await prisma.cachedTrack.update({
          where: { id: track.id },
          data: {
            summaryCheckedAt: new Date(),
            summaryStatus: 'error',
            summaryError: e?.message ?? 'Unknown summary error',
          },
        });
      }

      processed++;
      await updateJob({ processed });
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }

  const job = await getJob();
  await updateJob({ phasesCompleted: [...job.phasesCompleted, 'summaries'] });
}
