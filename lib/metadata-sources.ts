import { prisma } from '@/lib/db';

export type MetadataOutcome =
  | { status: 'found'; value: string }
  | { status: 'unavailable' };

type ArtistInput = {
  id: string;
  name: string;
  ratingKey: string;
  summary?: string | null;
};

type TrackInput = {
  title: string;
  artistName?: string | null;
  albumTitle?: string | null;
  summary?: string | null;
};

export function normalizeBillboardKey(title: string, artist: string): string {
  return `${title}|${artist}`.toLowerCase().replace(/[^a-z0-9|]/g, '');
}

export async function buildBillboardIndex(): Promise<Map<string, { peak: number; weeks: number }>> {
  const url = 'https://raw.githubusercontent.com/mhollingshead/billboard-hot-100/main/chart-data/chart-data.json';
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to fetch billboard data: ${res.status}`);

  const data: Array<{ date: string; data: Array<{ rank: number; song: string; artist: string; weeks_on_chart: number }> }> = await res.json();
  const index = new Map<string, { peak: number; weeks: number }>();

  for (const week of data) {
    for (const entry of week.data ?? []) {
      const key = normalizeBillboardKey(entry.song ?? '', entry.artist ?? '');
      const existing = index.get(key);
      if (existing) {
        if (entry.rank < existing.peak) existing.peak = entry.rank;
        if (entry.weeks_on_chart > existing.weeks) existing.weeks = entry.weeks_on_chart;
      } else {
        index.set(key, { peak: entry.rank, weeks: entry.weeks_on_chart });
      }
    }
  }

  return index;
}

async function wikiSearch(query: string): Promise<string | null> {
  const searchUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&srlimit=3&format=json`;
  const searchRes = await fetch(searchUrl, { headers: { 'User-Agent': 'PlexJukebox/1.0' } });
  if (!searchRes.ok) throw new Error(`Wikipedia search failed: ${searchRes.status}`);

  const searchData = await searchRes.json();
  const results = searchData?.query?.search;
  if (!results?.length) return null;

  const pageTitle = results[0]?.title;
  if (!pageTitle) return null;

  const extractUrl = `https://en.wikipedia.org/w/api.php?action=query&prop=extracts&exintro=true&explaintext=true&titles=${encodeURIComponent(pageTitle)}&format=json`;
  const extractRes = await fetch(extractUrl, { headers: { 'User-Agent': 'PlexJukebox/1.0' } });
  if (!extractRes.ok) throw new Error(`Wikipedia extract failed: ${extractRes.status}`);

  const extractData = await extractRes.json();
  const pages = extractData?.query?.pages;
  if (!pages) return null;

  const page = Object.values(pages)[0] as any;
  const extract = page?.extract?.trim();
  if (!extract || extract.length < 20) return null;

  const sentences = extract.split(/(?<=[.!?])\s+/);
  const brief = sentences.slice(0, 3).join(' ');
  return brief.length > 500 ? `${brief.slice(0, 497)}...` : brief;
}

export async function fetchTrackSummaryFromSources(track: TrackInput): Promise<MetadataOutcome> {
  const cached = track.summary?.trim();
  if (cached) return { status: 'found', value: cached };

  const title = track.title;
  const artist = track.artistName ?? '';
  const album = track.albumTitle ?? '';
  const queries = [
    `${title} ${artist} song`,
    `"${title}" song ${artist}`,
    ...(album ? [`${album} ${artist} album`] : []),
    `${artist} musician`,
    `${artist} band`,
  ];

  for (const query of queries) {
    const summary = await wikiSearch(query);
    if (summary) return { status: 'found', value: summary };
  }

  return { status: 'unavailable' };
}

export async function fetchArtistBioFromSources(artist: ArtistInput): Promise<MetadataOutcome> {
  const cached = artist.summary?.trim();
  if (cached) return { status: 'found', value: cached };

  const config = await prisma.plexConfig.findUnique({ where: { id: 'default' } });
  if (config) {
    try {
      const res = await fetch(`${config.serverUrl}/library/metadata/${artist.ratingKey}?X-Plex-Token=${config.token}`, {
        headers: { Accept: 'application/json' },
      });

      if (res.ok) {
        const data = await res.json();
        const plexSummary = data?.MediaContainer?.Metadata?.[0]?.summary?.trim() ?? '';
        if (plexSummary.length > 20) {
          return { status: 'found', value: plexSummary };
        }
      }
    } catch { /* continue to LLM fallback */ }
  }

  const apiKey = process.env.ABACUSAI_API_KEY;
  if (apiKey) {
    const llmRes = await fetch('https://apps.abacus.ai/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model: 'gpt-4.1-mini',
        messages: [{
          role: 'user',
          content: `Write a brief 2-3 sentence biography for the musical artist "${artist.name}". Focus on their genre, career highlights, and notable achievements. If you don't know this artist, say "No biography available."`,
        }],
        max_tokens: 300,
      }),
    });

    if (!llmRes.ok) throw new Error(`Artist bio LLM failed: ${llmRes.status}`);

    const data = await llmRes.json();
    const bio = data?.choices?.[0]?.message?.content?.trim() ?? '';
    if (bio && !bio.toLowerCase().includes('no biography available')) {
      return { status: 'found', value: bio };
    }
  }

  return { status: 'unavailable' };
}
