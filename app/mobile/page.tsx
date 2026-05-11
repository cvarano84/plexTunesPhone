"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  ChevronLeft,
  ListMusic,
  Loader2,
  Mic2,
  Music2,
  Pause,
  Play,
  Plus,
  Radio,
  Search,
  SkipBack,
  SkipForward,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { PlayerProvider, TrackInfo, usePlayer } from '@/lib/player-context';

interface QueueItem {
  id: string;
  title: string;
  artistName: string;
  thumb: string | null;
  albumTitle: string;
  duration: number | null;
}

interface TimedLine {
  time: number;
  text: string;
}

type MobileTab = 'stations' | 'playing' | 'artists' | 'search' | 'top-played';

function formatTime(seconds: number): string {
  if (!seconds || !isFinite(seconds)) return '0:00';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function parseLRC(lrc: string): TimedLine[] {
  const lines: TimedLine[] = [];
  for (const raw of lrc.split('\n')) {
    const match = raw.match(/^\[(\d{1,3}):(\d{2})(?:\.(\d{1,3}))?\]\s*(.*)$/);
    if (!match) continue;
    const mins = parseInt(match[1], 10);
    const secs = parseInt(match[2], 10);
    const ms = match[3] ? parseInt(match[3].padEnd(3, '0'), 10) : 0;
    const text = match[4]?.trim() ?? '';
    if (text) lines.push({ time: mins * 60 + secs + ms / 1000, text });
  }
  return lines.sort((a, b) => a.time - b.time);
}

function toTrackInfo(track: any): TrackInfo {
  return {
    id: track?.id ?? track?.ratingKey ?? '',
    title: track?.title ?? '',
    artistName: track?.artistName ?? track?.artist?.name ?? '',
    albumTitle: track?.albumTitle ?? track?.album?.title ?? '',
    thumb: track?.thumb ?? track?.album?.thumb ?? null,
    mediaKey: track?.mediaKey ?? null,
    duration: track?.duration ?? null,
    ratingKey: track?.ratingKey ?? track?.id ?? '',
    year: track?.year ?? track?.album?.year ?? null,
    artistId: track?.artistId ?? track?.artist?.id ?? null,
    albumId: track?.albumId ?? track?.album?.id ?? null,
  };
}

function PlexImg({ thumb, alt, size = 120 }: { thumb: string | null; alt: string; size?: number }) {
  if (!thumb) {
    return (
      <div className="w-full h-full bg-zinc-800 flex items-center justify-center">
        <Music2 className="w-6 h-6 text-zinc-600" />
      </div>
    );
  }

  const src = `/api/plex/image?thumb=${encodeURIComponent(thumb)}&w=${size}&h=${size}`;
  return <img src={src} alt={alt} className="w-full h-full object-cover" loading="lazy" />;
}

function MobileSyncedLyrics({
  lyrics,
  syncedLyrics,
  currentTime,
  duration,
}: {
  lyrics: string | null;
  syncedLyrics: string | null;
  currentTime: number;
  duration: number;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const lineRefs = useRef<(HTMLParagraphElement | null)[]>([]);
  const [activeLineIdx, setActiveLineIdx] = useState(0);
  const lastScrollTime = useRef(0);

  const timedLines = useMemo<TimedLine[]>(() => {
    if (syncedLyrics) {
      const parsed = parseLRC(syncedLyrics);
      if (parsed.length > 0) return parsed;
    }
    if (!lyrics) return [];

    const lines = lyrics.split('\n').filter((line) => line.trim().length > 0);
    if (lines.length > 0 && duration > 0) {
      const interval = duration / lines.length;
      return lines.map((text, i) => ({ time: i * interval, text }));
    }
    return lines.map((text, i) => ({ time: i, text }));
  }, [syncedLyrics, lyrics, duration]);

  useEffect(() => {
    lineRefs.current = new Array(timedLines.length).fill(null);
  }, [timedLines.length]);

  useEffect(() => {
    if (timedLines.length === 0) {
      setActiveLineIdx(0);
      return;
    }

    let idx = 0;
    for (let i = timedLines.length - 1; i >= 0; i--) {
      if (currentTime >= timedLines[i].time) {
        idx = i;
        break;
      }
    }
    setActiveLineIdx(idx);
  }, [currentTime, timedLines]);

  useEffect(() => {
    const container = containerRef.current;
    const activeLine = lineRefs.current[activeLineIdx];
    if (!container || !activeLine) return;

    const now = Date.now();
    if (now - lastScrollTime.current < 400) return;
    lastScrollTime.current = now;

    const containerRect = container.getBoundingClientRect();
    const lineRect = activeLine.getBoundingClientRect();
    const lineCenter = lineRect.top - containerRect.top + lineRect.height / 2;
    container.scrollBy({ top: lineCenter - containerRect.height / 2, behavior: 'smooth' });
  }, [activeLineIdx]);

  if (timedLines.length === 0) {
    return (
      <div className="flex items-center justify-center py-8 text-zinc-500">
        <Mic2 className="w-5 h-5 mr-2" /> No lyrics available
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className="max-h-[36dvh] overflow-y-auto px-3 py-4 scrollbar-none"
      style={{
        maskImage: 'linear-gradient(to bottom, transparent 0%, black 12%, black 88%, transparent 100%)',
        WebkitMaskImage: 'linear-gradient(to bottom, transparent 0%, black 12%, black 88%, transparent 100%)',
      }}
    >
      <div style={{ height: '30%' }} />
      <div className="text-center flex flex-col gap-2">
        {timedLines.map((line, i) => {
          const isActive = i === activeLineIdx;
          const distance = Math.abs(i - activeLineIdx);
          return (
            <p
              key={`${i}-${line.text.slice(0, 10)}`}
              ref={(el) => { lineRefs.current[i] = el; }}
              className="transition-all duration-500 ease-out leading-relaxed"
              style={{
                fontWeight: isActive ? 700 : 400,
                color: isActive ? '#ffffff' : '#a1a1aa',
                opacity: isActive ? 1 : Math.max(0.2, 1 - distance * 0.18),
                fontSize: isActive ? '0.95rem' : '0.85rem',
              }}
            >
              {line.text}
            </p>
          );
        })}
      </div>
      <div style={{ height: '30%' }} />
    </div>
  );
}

function StationTile({ station, onPlay, loading }: { station: any; onPlay: () => void; loading: boolean }) {
  const art = station?.sampleArt ?? [];
  const stationName = station?.name ?? [station?.decade, station?.genre].filter(Boolean).join(' ');
  const collage = art.slice(0, art.length >= 4 ? 4 : 1);

  return (
    <button
      onClick={onPlay}
      disabled={loading}
      className="relative aspect-square rounded-xl overflow-hidden bg-zinc-900 text-left active:scale-[0.98] transition disabled:opacity-70"
    >
      {collage.length >= 4 ? (
        <div className="grid grid-cols-2 grid-rows-2 w-full h-full">
          {collage.map((thumb: string, i: number) => (
            <PlexImg key={`${thumb}-${i}`} thumb={thumb} alt="" size={180} />
          ))}
        </div>
      ) : collage.length === 1 ? (
        <PlexImg thumb={collage[0]} alt="" size={360} />
      ) : (
        <div className="w-full h-full flex items-center justify-center">
          <Radio className="w-12 h-12 text-zinc-700" />
        </div>
      )}
      <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-transparent" />
      <div className="absolute inset-x-0 bottom-0 p-3">
        <div className="flex items-end justify-between gap-2">
          <div className="min-w-0">
            <p className="text-sm font-bold truncate">{stationName}</p>
            <p className="text-[11px] text-zinc-300">{station?.trackCount ?? 0} tracks</p>
          </div>
          <span className="w-9 h-9 rounded-full bg-purple-600 flex items-center justify-center flex-shrink-0">
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4 ml-0.5" />}
          </span>
        </div>
      </div>
    </button>
  );
}

function MobilePageInner() {
  const {
    currentTrack,
    queue,
    isPlaying,
    currentTime,
    duration,
    volume,
    queueIndex,
    currentStationName,
    playQueue,
    addToQueue: playerAddToQueue,
    nextTrack,
    prevTrack,
    togglePlay,
    seek,
    setVolume,
    setCurrentStationId,
    setCurrentStationName,
  } = usePlayer();

  const [tab, setTab] = useState<MobileTab>('stations');
  const [stations, setStations] = useState<any[]>([]);
  const [stationsLoading, setStationsLoading] = useState(false);
  const [playingStation, setPlayingStation] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [searching, setSearching] = useState(false);

  const [lyrics, setLyrics] = useState<string | null>(null);
  const [syncedLyrics, setSyncedLyrics] = useState<string | null>(null);
  const [lyricsLoading, setLyricsLoading] = useState(false);
  const [showLyrics, setShowLyrics] = useState(false);

  const [addedIds, setAddedIds] = useState<Set<string>>(new Set());
  const lastAddedIdRef = useRef<string>('');
  const lastTrackIdRef = useRef<string>('');

  const [artistBrowse, setArtistBrowse] = useState<'list' | 'artist-detail' | 'album-detail'>('list');
  const [artists, setArtists] = useState<any[]>([]);
  const [artistsLoading, setArtistsLoading] = useState(false);
  const [artistLetter, setArtistLetter] = useState<string | null>(null);
  const [selectedArtist, setSelectedArtist] = useState<any>(null);
  const [selectedAlbum, setSelectedAlbum] = useState<any>(null);
  const [artistDetailLoading, setArtistDetailLoading] = useState(false);
  const [albumDetailLoading, setAlbumDetailLoading] = useState(false);
  const artistListRef = useRef<HTMLDivElement>(null);
  const allMobileArtistsRef = useRef<any[]>([]);

  const [topTracks, setTopTracks] = useState<any[]>([]);
  const [topLoading, setTopLoading] = useState(false);
  const [topPeriod, setTopPeriod] = useState('all');

  const currentQueue = useMemo<QueueItem[]>(
    () => queue.map((t) => ({
      id: t.id,
      title: t.title,
      artistName: t.artistName,
      thumb: t.thumb,
      albumTitle: t.albumTitle,
      duration: t.duration,
    })),
    [queue],
  );
  const previousTrackCount = 3;
  const upcomingTracks = queueIndex >= 0 ? currentQueue.slice(queueIndex + 1) : [];
  const prevTracks = queueIndex > 0 ? currentQueue.slice(Math.max(0, queueIndex - previousTrackCount), queueIndex) : [];
  const durationSeconds = duration || ((currentTrack?.duration ?? 0) / 1000);
  const progress = durationSeconds > 0 ? Math.min(100, (currentTime / durationSeconds) * 100) : 0;
  const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

  const fetchStations = useCallback(async () => {
    setStationsLoading(true);
    try {
      const res = await fetch('/api/stations');
      const data = await res?.json?.();
      setStations(data?.stations ?? []);
    } catch {
      setStations([]);
    } finally {
      setStationsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchStations();
  }, [fetchStations]);

  const playStation = useCallback(async (station: any) => {
    const stationId = station?.id ?? '';
    setPlayingStation(stationId);
    try {
      const res = await fetch(`/api/stations/${stationId}/tracks?limit=30`);
      const data = await res?.json?.();
      const tracks = (data?.tracks ?? []).map(toTrackInfo).filter((track: TrackInfo) => track.mediaKey);

      if (tracks.length > 0) {
        playQueue(tracks, 0);
        setCurrentStationId(stationId);
        setCurrentStationName(station?.name ?? null);
        setTab('playing');
      }
    } finally {
      setPlayingStation(null);
    }
  }, [playQueue, setCurrentStationId, setCurrentStationName]);

  useEffect(() => {
    const track = currentTrack;
    if (!track?.title || !track?.artistName) {
      setLyrics(null);
      setSyncedLyrics(null);
      return;
    }

    const trackKey = `${track.title}|${track.artistName}`;
    if (trackKey === lastTrackIdRef.current) return;
    lastTrackIdRef.current = trackKey;
    setLyricsLoading(true);
    setLyrics(null);
    setSyncedLyrics(null);

    fetch(`/api/lyrics?title=${encodeURIComponent(track.title)}&artist=${encodeURIComponent(track.artistName)}&album=${encodeURIComponent(track.albumTitle || '')}&duration=${durationSeconds ? Math.floor(durationSeconds) : ''}`)
      .then((r) => r?.json?.())
      .then((data) => {
        setSyncedLyrics(data?.syncedLyrics ?? null);
        setLyrics(data?.lyrics ?? null);
        setLyricsLoading(false);
      })
      .catch(() => setLyricsLoading(false));
  }, [currentTrack?.title, currentTrack?.artistName, currentTrack?.albumTitle, durationSeconds]);

  const doSearch = useCallback(async (q: string) => {
    if (!q.trim()) {
      setSearchResults([]);
      return;
    }
    setSearching(true);
    try {
      const res = await fetch(`/api/search?q=${encodeURIComponent(q)}`);
      const data = await res?.json?.();
      const flat: any[] = [];
      for (const a of (data?.artists ?? [])) flat.push({ ...a, type: 'artist', name: a.name });
      for (const a of (data?.albums ?? [])) flat.push({ ...a, type: 'album', artistName: a.artist?.name ?? '' });
      for (const t of (data?.tracks ?? [])) {
        flat.push({ ...t, type: 'track', artistName: t.artist?.name ?? '', albumTitle: t.album?.title ?? '', thumb: t.thumb ?? t.album?.thumb ?? null });
      }
      setSearchResults(flat);
    } catch {
      setSearchResults([]);
    } finally {
      setSearching(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (searchQuery.trim()) doSearch(searchQuery);
    }, 400);
    return () => clearTimeout(timer);
  }, [searchQuery, doSearch]);

  const addTrack = useCallback(async (track: any) => {
    const trackInfo = toTrackInfo(track);
    const lastInQueue = queue.length > 0 ? queue[queue.length - 1] : null;
    if (!trackInfo.id || lastInQueue?.id === trackInfo.id || lastAddedIdRef.current === trackInfo.id) {
      return { error: 'duplicate' };
    }

    playerAddToQueue(trackInfo);
    lastAddedIdRef.current = trackInfo.id;
    setAddedIds((prev) => new Set(prev).add(trackInfo.id));
    return { ok: true };
  }, [playerAddToQueue, queue]);

  const fetchArtists = useCallback(async () => {
    setArtistsLoading(true);
    try {
      const params = new URLSearchParams({ page: '1', limit: '5000' });
      const res = await fetch(`/api/artists?${params}`);
      const data = await res?.json?.();
      const allArtists = data?.artists ?? [];
      setArtists(allArtists);
      allMobileArtistsRef.current = allArtists;
    } catch {
      setArtists([]);
    } finally {
      setArtistsLoading(false);
    }
  }, []);

  const fetchArtistDetail = useCallback(async (id: string) => {
    setArtistDetailLoading(true);
    try {
      const res = await fetch(`/api/artists/${id}`);
      const data = await res?.json?.();
      setSelectedArtist(data?.artist ?? data);
    } catch {
      setSelectedArtist(null);
    } finally {
      setArtistDetailLoading(false);
    }
  }, []);

  const fetchAlbumDetail = useCallback(async (id: string) => {
    setAlbumDetailLoading(true);
    try {
      const res = await fetch(`/api/albums/${id}`);
      const data = await res?.json?.();
      setSelectedAlbum(data?.album ?? data);
    } catch {
      setSelectedAlbum(null);
    } finally {
      setAlbumDetailLoading(false);
    }
  }, []);

  useEffect(() => {
    if (tab === 'artists' && artistBrowse === 'list' && allMobileArtistsRef.current.length === 0) {
      fetchArtists();
    }
  }, [tab, artistBrowse, fetchArtists]);

  useEffect(() => {
    if (tab !== 'top-played') return;
    setTopLoading(true);
    fetch(`/api/tracks/stats?period=${topPeriod}&limit=50`)
      .then((r) => r?.json?.())
      .then((data) => {
        setTopTracks(data?.tracks ?? []);
        setTopLoading(false);
      })
      .catch(() => {
        setTopTracks([]);
        setTopLoading(false);
      });
  }, [tab, topPeriod]);

  const AddButton = ({ item, small }: { item: any; small?: boolean }) => {
    const [status, setStatus] = useState<'idle' | 'added' | 'duplicate'>('idle');
    const itemId = item?.id ?? item?.ratingKey ?? '';
    const isAdded = addedIds.has(itemId);

    const handleAdd = async () => {
      const result = await addTrack(item);
      if (result?.error === 'duplicate') {
        setStatus('duplicate');
        setTimeout(() => setStatus('idle'), 2000);
      } else {
        setStatus('added');
      }
    };

    if (status === 'duplicate') {
      return (
        <span className={`${small ? 'text-[10px] px-2 py-1' : 'text-xs px-3 py-1.5'} rounded-lg bg-amber-900/30 text-amber-400 whitespace-nowrap flex-shrink-0`}>
          <AlertCircle className="w-3 h-3 inline mr-1" /> Back-to-back
        </span>
      );
    }
    if (isAdded || status === 'added') {
      return <span className={`${small ? 'text-[10px] px-2 py-1' : 'text-xs px-3 py-1.5'} rounded-lg bg-green-900/30 text-green-400 whitespace-nowrap flex-shrink-0`}>Added</span>;
    }
    return (
      <button
        onClick={handleAdd}
        className={`${small ? 'text-[10px] px-2 py-1' : 'text-xs px-3 py-1.5'} rounded-lg bg-purple-600 text-white active:bg-purple-700 transition-colors flex items-center gap-1 whitespace-nowrap flex-shrink-0`}
      >
        <Plus className="w-3 h-3" /> Queue
      </button>
    );
  };

  return (
    <div
      className="h-[100dvh] bg-zinc-950 text-white flex flex-col overflow-hidden"
      style={{ paddingTop: 'env(safe-area-inset-top)', paddingBottom: 'env(safe-area-inset-bottom)' }}
    >
      <div className="px-4 pt-4 pb-2 flex-shrink-0">
        <h1 className="text-lg font-bold tracking-tight truncate">Plex Jukebox</h1>
        <p className="text-xs text-zinc-500 truncate">Pick a station and keep listening from your phone</p>
      </div>

      <div className="flex border-b border-zinc-800 flex-shrink-0 overflow-x-auto scrollbar-none px-1">
        {[
          { id: 'stations' as const, label: 'Stations', icon: Radio },
          { id: 'playing' as const, label: 'Playing', icon: Music2 },
          { id: 'artists' as const, label: 'Artists', icon: Users },
          { id: 'search' as const, label: 'Search', icon: Search },
          { id: 'top-played' as const, label: 'Top', icon: BarChart3 },
        ].map((item) => (
          <button
            key={item.id}
            onClick={() => {
              setTab(item.id);
              if (item.id === 'artists') setArtistBrowse('list');
            }}
            className={`min-w-[72px] flex-1 flex items-center justify-center gap-1 px-2 py-3 text-[11px] font-medium transition-colors ${
              tab === item.id ? 'text-white border-b-2 border-purple-500' : 'text-zinc-500'
            }`}
          >
            <item.icon className="w-3.5 h-3.5 flex-shrink-0" />
            <span className="truncate">{item.label}</span>
          </button>
        ))}
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto scrollbar-none">
        {tab === 'stations' && (
          <div className="p-4 pb-24">
            <div className="flex items-center justify-between gap-3 mb-3">
              <div>
                <h2 className="text-sm font-semibold flex items-center gap-2">
                  <Radio className="w-4 h-4 text-purple-400" /> Smart Stations
                </h2>
                <p className="text-[11px] text-zinc-500">Tap once to start a phone-friendly queue.</p>
              </div>
              <button
                onClick={fetchStations}
                className="text-xs px-3 py-2 rounded-lg bg-zinc-800 text-zinc-300 active:bg-zinc-700 flex-shrink-0"
              >
                Refresh
              </button>
            </div>

            {stationsLoading ? (
              <div className="flex items-center justify-center py-16">
                <Loader2 className="w-6 h-6 animate-spin text-zinc-500" />
              </div>
            ) : stations.length > 0 ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {stations.map((station) => (
                  <StationTile
                    key={station.id}
                    station={station}
                    loading={playingStation === station.id}
                    onPlay={() => playStation(station)}
                  />
                ))}
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center py-16 text-zinc-500 text-center">
                <Radio className="w-12 h-12 mb-3" />
                <p className="text-sm">No stations found</p>
              </div>
            )}
          </div>
        )}

        {tab === 'playing' && (
          <div className="p-4 pb-24">
            {currentTrack ? (
              <div className="space-y-4">
                <div className="aspect-square w-full max-w-[min(76vw,300px)] mx-auto rounded-xl overflow-hidden shadow-2xl bg-zinc-900">
                  <PlexImg thumb={currentTrack.thumb} alt={currentTrack.title} size={640} />
                </div>

                <div className="text-center min-w-0">
                  <p className="text-lg font-bold truncate">{currentTrack.title}</p>
                  <p className="text-sm text-zinc-400 truncate">{currentTrack.artistName}</p>
                  <p className="text-xs text-zinc-500 truncate">{currentTrack.albumTitle}</p>
                  {currentStationName && <p className="text-xs text-purple-400 mt-1 truncate">Station: {currentStationName}</p>}
                </div>

                <div className="space-y-2">
                  <button
                    className="w-full h-4 flex items-center touch-none"
                    onClick={(e) => {
                      const rect = e.currentTarget.getBoundingClientRect();
                      const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                      seek(pct * durationSeconds);
                    }}
                  >
                    <span className="w-full h-1.5 bg-zinc-800 rounded-full overflow-hidden block">
                      <span className="h-full bg-purple-500 rounded-full block" style={{ width: `${progress}%` }} />
                    </span>
                  </button>
                  <div className="flex justify-between text-[10px] text-zinc-500">
                    <span>{formatTime(currentTime)}</span>
                    <span>{formatTime(durationSeconds)}</span>
                  </div>
                </div>

                <div className="flex items-center justify-center gap-5">
                  <button onClick={prevTrack} className="w-12 h-12 rounded-full bg-zinc-900 flex items-center justify-center active:bg-zinc-800">
                    <SkipBack className="w-5 h-5" />
                  </button>
                  <button onClick={togglePlay} className="w-16 h-16 rounded-full bg-purple-600 flex items-center justify-center active:bg-purple-700">
                    {isPlaying ? <Pause className="w-7 h-7" /> : <Play className="w-7 h-7 ml-0.5" />}
                  </button>
                  <button onClick={nextTrack} className="w-12 h-12 rounded-full bg-zinc-900 flex items-center justify-center active:bg-zinc-800">
                    <SkipForward className="w-5 h-5" />
                  </button>
                </div>

                <div className="flex items-center gap-3 bg-zinc-900 rounded-xl px-3 py-2">
                  <button onClick={() => setVolume(volume === 0 ? 0.8 : 0)} className="w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0">
                    {volume === 0 ? <VolumeX className="w-4 h-4 text-zinc-400" /> : <Volume2 className="w-4 h-4 text-zinc-400" />}
                  </button>
                  <input
                    type="range"
                    min="0"
                    max="100"
                    value={Math.round(volume * 100)}
                    onChange={(e) => setVolume(parseInt(e.target.value, 10) / 100)}
                    className="w-full accent-purple-500"
                    aria-label="Volume"
                  />
                </div>

                <button
                  onClick={() => setShowLyrics(!showLyrics)}
                  className="w-full flex items-center justify-center gap-2 py-3 rounded-lg bg-zinc-800 text-sm font-medium active:bg-zinc-700 transition-colors"
                >
                  <Mic2 className="w-4 h-4" />
                  {showLyrics ? 'Hide Lyrics' : 'Show Lyrics'}
                </button>

                {showLyrics && (
                  <div className="bg-zinc-900 rounded-lg">
                    {lyricsLoading ? (
                      <div className="flex items-center justify-center gap-2 text-zinc-500 py-4">
                        <Loader2 className="w-4 h-4 animate-spin" /> Loading lyrics...
                      </div>
                    ) : (
                      <MobileSyncedLyrics lyrics={lyrics} syncedLyrics={syncedLyrics} currentTime={currentTime} duration={durationSeconds} />
                    )}
                  </div>
                )}

                <div className="pt-3 border-t border-zinc-800">
                  <h3 className="text-sm font-semibold mb-2 flex items-center gap-2">
                    <ListMusic className="w-4 h-4 text-purple-400" /> Queue
                  </h3>

                  {prevTracks.length > 0 && (
                    <div className="mb-2">
                      <p className="text-[10px] text-zinc-600 uppercase tracking-wider mb-1">Previously Played</p>
                      {prevTracks.map((q, i) => (
                        <div key={`prev-${i}`} className="flex items-center gap-2 py-1.5 opacity-50">
                          <div className="w-7 h-7 rounded overflow-hidden bg-zinc-800 flex-shrink-0">
                            <PlexImg thumb={q.thumb} alt={q.title} size={60} />
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-xs truncate">{q.title}</p>
                            <p className="text-[10px] text-zinc-600 truncate">{q.artistName}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="flex items-center gap-2 py-1.5 mb-1 bg-purple-500/10 rounded-lg px-2">
                    <div className="w-7 h-7 rounded overflow-hidden bg-zinc-800 flex-shrink-0">
                      <PlexImg thumb={currentTrack.thumb} alt={currentTrack.title} size={60} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-bold truncate text-purple-300">{currentTrack.title}</p>
                      <p className="text-[10px] text-purple-400/70 truncate">{currentTrack.artistName}</p>
                    </div>
                    <span className="text-[9px] text-purple-400 font-medium flex-shrink-0">NOW</span>
                  </div>

                  {upcomingTracks.length > 0 ? (
                    <div>
                      <p className="text-[10px] text-zinc-600 uppercase tracking-wider mb-1">Up Next</p>
                      {upcomingTracks.slice(0, 20).map((q, i) => (
                        <div key={`up-${i}`} className="flex items-center gap-2 py-1.5">
                          <span className="text-[10px] text-zinc-600 w-4 text-center flex-shrink-0">{i + 1}</span>
                          <div className="w-7 h-7 rounded overflow-hidden bg-zinc-800 flex-shrink-0">
                            <PlexImg thumb={q.thumb} alt={q.title} size={60} />
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-xs truncate">{q.title}</p>
                            <p className="text-[10px] text-zinc-600 truncate">{q.artistName}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-zinc-600 py-2">Queue is empty</p>
                  )}
                </div>
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center py-16 text-zinc-500 text-center">
                <Music2 className="w-12 h-12 mb-3" />
                <p className="text-sm">Nothing playing</p>
                <p className="text-xs mt-1">Start a station to listen from this phone.</p>
                <button onClick={() => setTab('stations')} className="mt-4 px-4 py-2 rounded-lg bg-purple-600 text-white text-sm">
                  Browse Stations
                </button>
              </div>
            )}
          </div>
        )}

        {tab === 'artists' && (
          <div className="min-h-full">
            {artistBrowse === 'list' && (
              <>
                <div className="flex flex-wrap gap-1 px-3 py-2 bg-zinc-950 border-b border-zinc-800/50 sticky top-0 z-10">
                  <button
                    onClick={() => {
                      setArtistLetter(null);
                      artistListRef.current?.scrollTo?.({ top: 0, behavior: 'smooth' });
                    }}
                    className={`px-2 py-1 rounded text-[10px] font-medium ${!artistLetter ? 'bg-purple-600 text-white' : 'bg-zinc-800 text-zinc-400 active:bg-zinc-700'}`}
                  >
                    All
                  </button>
                  {LETTERS.map((letter) => (
                    <button
                      key={letter}
                      onClick={() => {
                        setArtistLetter(letter);
                        const list = allMobileArtistsRef.current.length > 0 ? allMobileArtistsRef.current : artists;
                        const idx = list.findIndex((artist: any) => (artist?.name ?? '').toUpperCase().startsWith(letter));
                        if (idx >= 0 && artistListRef.current) {
                          const items = artistListRef.current.querySelectorAll('[data-artist-idx]');
                          const targetEl = items[idx] as HTMLElement;
                          targetEl?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                        }
                      }}
                      className={`w-7 h-7 rounded text-[10px] font-medium flex items-center justify-center ${artistLetter === letter ? 'bg-purple-600 text-white' : 'bg-zinc-800 text-zinc-400 active:bg-zinc-700'}`}
                    >
                      {letter}
                    </button>
                  ))}
                </div>

                <div ref={artistListRef} className="px-4 pt-2 pb-24">
                  {artistsLoading ? (
                    <div className="flex items-center justify-center py-8">
                      <Loader2 className="w-5 h-5 animate-spin text-zinc-500" />
                    </div>
                  ) : artists.length > 0 ? (
                    <div className="space-y-1">
                      {artists.map((artist: any, ai: number) => (
                        <button
                          key={artist.id}
                          data-artist-idx={ai}
                          onClick={() => {
                            fetchArtistDetail(artist.id);
                            setArtistBrowse('artist-detail');
                          }}
                          className="w-full flex items-center gap-3 p-2.5 rounded-lg bg-zinc-900 active:bg-zinc-800 transition-colors text-left"
                        >
                          <div className="w-10 h-10 rounded-full overflow-hidden bg-zinc-800 flex-shrink-0">
                            <PlexImg thumb={artist.thumb} alt={artist.name} size={80} />
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-medium truncate">{artist.name}</p>
                            <p className="text-[10px] text-zinc-500 truncate">{artist._count?.cachedAlbums ?? 0} albums / {artist._count?.cachedTracks ?? 0} tracks</p>
                          </div>
                          <ChevronLeft className="w-4 h-4 text-zinc-600 rotate-180 flex-shrink-0" />
                        </button>
                      ))}
                      <p className="text-center text-xs text-zinc-600 pt-2">{artists.length} artists</p>
                    </div>
                  ) : (
                    <p className="text-center text-zinc-500 text-sm py-8">No artists found</p>
                  )}
                </div>
              </>
            )}

            {artistBrowse === 'artist-detail' && (
              <div className="p-4 pb-24">
                <button onClick={() => { setArtistBrowse('list'); setSelectedArtist(null); }} className="flex items-center gap-1 text-xs text-purple-400 mb-3 active:text-purple-300">
                  <ChevronLeft className="w-4 h-4" /> All Artists
                </button>
                {artistDetailLoading ? (
                  <div className="flex items-center justify-center py-8">
                    <Loader2 className="w-5 h-5 animate-spin text-zinc-500" />
                  </div>
                ) : selectedArtist ? (
                  <>
                    <div className="flex items-center gap-3 mb-4 min-w-0">
                      <div className="w-16 h-16 rounded-full overflow-hidden bg-zinc-800 flex-shrink-0">
                        <PlexImg thumb={selectedArtist.thumb} alt={selectedArtist.name} size={120} />
                      </div>
                      <div className="min-w-0">
                        <p className="text-lg font-bold truncate">{selectedArtist.name}</p>
                        <p className="text-xs text-zinc-500 truncate">{selectedArtist.cachedAlbums?.length ?? 0} albums / {selectedArtist.cachedTracks?.length ?? 0} tracks</p>
                      </div>
                    </div>

                    <p className="text-xs text-zinc-500 uppercase tracking-wider mb-2 font-medium">Albums</p>
                    <div className="space-y-1 mb-4">
                      {(selectedArtist.cachedAlbums ?? []).map((album: any) => (
                        <button
                          key={album.id}
                          onClick={() => { fetchAlbumDetail(album.id); setArtistBrowse('album-detail'); }}
                          className="w-full flex items-center gap-3 p-2.5 rounded-lg bg-zinc-900 active:bg-zinc-800 transition-colors text-left"
                        >
                          <div className="w-10 h-10 rounded overflow-hidden bg-zinc-800 flex-shrink-0">
                            <PlexImg thumb={album.thumb} alt={album.title} size={80} />
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-sm truncate">{album.title}</p>
                            <p className="text-[10px] text-zinc-500">{album.year || ''}</p>
                          </div>
                          <ChevronLeft className="w-4 h-4 text-zinc-600 rotate-180 flex-shrink-0" />
                        </button>
                      ))}
                    </div>

                    <p className="text-xs text-zinc-500 uppercase tracking-wider mb-2 font-medium">Tracks</p>
                    <div className="space-y-1">
                      {(selectedArtist.cachedTracks ?? []).map((track: any) => (
                        <div key={track.id} className="flex items-center gap-2 p-2 rounded-lg bg-zinc-900">
                          <div className="w-8 h-8 rounded overflow-hidden bg-zinc-800 flex-shrink-0">
                            <PlexImg thumb={track.thumb ?? track.album?.thumb} alt={track.title} size={60} />
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-xs truncate">{track.title}</p>
                            <p className="text-[10px] text-zinc-600 truncate">{track.album?.title ?? ''}</p>
                          </div>
                          <AddButton item={{ ...track, artistName: selectedArtist.name, albumTitle: track.album?.title ?? '' }} small />
                        </div>
                      ))}
                    </div>
                  </>
                ) : (
                  <p className="text-center text-zinc-500 text-sm py-8">Artist not found</p>
                )}
              </div>
            )}

            {artistBrowse === 'album-detail' && (
              <div className="p-4 pb-24">
                <button onClick={() => { setArtistBrowse('artist-detail'); setSelectedAlbum(null); }} className="flex items-center gap-1 text-xs text-purple-400 mb-3 active:text-purple-300">
                  <ChevronLeft className="w-4 h-4" /> <span className="truncate">{selectedArtist?.name ?? 'Back'}</span>
                </button>
                {albumDetailLoading ? (
                  <div className="flex items-center justify-center py-8">
                    <Loader2 className="w-5 h-5 animate-spin text-zinc-500" />
                  </div>
                ) : selectedAlbum ? (
                  <>
                    <div className="flex items-center gap-3 mb-4 min-w-0">
                      <div className="w-16 h-16 rounded-lg overflow-hidden bg-zinc-800 flex-shrink-0">
                        <PlexImg thumb={selectedAlbum.thumb} alt={selectedAlbum.title} size={120} />
                      </div>
                      <div className="min-w-0">
                        <p className="text-base font-bold truncate">{selectedAlbum.title}</p>
                        <p className="text-xs text-zinc-500 truncate">{selectedAlbum.artist?.name ?? ''} {selectedAlbum.year ? `/ ${selectedAlbum.year}` : ''}</p>
                        <p className="text-[10px] text-zinc-600">{selectedAlbum.cachedTracks?.length ?? 0} tracks</p>
                      </div>
                    </div>
                    <div className="space-y-1">
                      {(selectedAlbum.cachedTracks ?? []).map((track: any, i: number) => (
                        <div key={track.id} className="flex items-center gap-2 p-2 rounded-lg bg-zinc-900">
                          <span className="text-[10px] text-zinc-600 w-5 text-center flex-shrink-0">{track.trackNumber ?? i + 1}</span>
                          <div className="flex-1 min-w-0">
                            <p className="text-xs truncate">{track.title}</p>
                          </div>
                          <AddButton item={{ ...track, artistName: selectedAlbum.artist?.name ?? '', albumTitle: selectedAlbum.title ?? '' }} small />
                        </div>
                      ))}
                    </div>
                  </>
                ) : (
                  <p className="text-center text-zinc-500 text-sm py-8">Album not found</p>
                )}
              </div>
            )}
          </div>
        )}

        {tab === 'search' && (
          <div className="p-4 pb-24">
            <div className="relative mb-4">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-500" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search artists, albums, tracks..."
                className="w-full pl-10 pr-4 py-3 bg-zinc-900 border border-zinc-800 rounded-xl text-sm text-white placeholder-zinc-600 focus:outline-none focus:border-purple-500 transition-colors"
                autoFocus
              />
            </div>
            {searching ? (
              <div className="flex items-center justify-center gap-2 text-zinc-500 py-8">
                <Loader2 className="w-4 h-4 animate-spin" /> Searching...
              </div>
            ) : searchResults.length > 0 ? (
              <div className="space-y-1">
                {searchResults.map((result: any) => (
                  <div key={`${result.type}-${result.id}`} className="flex items-center gap-2 p-2.5 rounded-lg bg-zinc-900">
                    <div className="w-10 h-10 rounded overflow-hidden bg-zinc-800 flex-shrink-0">
                      <PlexImg thumb={result.thumb} alt={result.title ?? result.name ?? ''} size={80} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm truncate">{result.title ?? result.name ?? ''}</p>
                      <p className="text-xs text-zinc-500 truncate">
                        {result.type === 'track' ? `${result.artistName} - ${result.albumTitle}` : result.type === 'album' ? `${result.artistName} / Album` : 'Artist'}
                      </p>
                    </div>
                    {result.type === 'track' && <AddButton item={result} />}
                    {result.type === 'artist' && (
                      <button onClick={() => { fetchArtistDetail(result.id); setTab('artists'); setArtistBrowse('artist-detail'); }} className="text-xs px-3 py-1.5 rounded-lg bg-zinc-800 text-zinc-300 active:bg-zinc-700 flex-shrink-0">
                        View
                      </button>
                    )}
                    {result.type === 'album' && (
                      <button onClick={() => { fetchAlbumDetail(result.id); setTab('artists'); setArtistBrowse('album-detail'); }} className="text-xs px-3 py-1.5 rounded-lg bg-zinc-800 text-zinc-300 active:bg-zinc-700 flex-shrink-0">
                        View
                      </button>
                    )}
                  </div>
                ))}
              </div>
            ) : searchQuery.trim() ? (
              <p className="text-center text-zinc-500 text-sm py-8">No results found</p>
            ) : (
              <p className="text-center text-zinc-600 text-sm py-8">Type to search your library</p>
            )}
          </div>
        )}

        {tab === 'top-played' && (
          <div className="p-4 pb-24">
            <div className="flex gap-2 mb-3 overflow-x-auto scrollbar-none">
              {[
                { id: '30d', label: '30d' },
                { id: '90d', label: '90d' },
                { id: '1y', label: '1yr' },
                { id: 'all', label: 'All' },
              ].map((period) => (
                <button
                  key={period.id}
                  onClick={() => setTopPeriod(period.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors flex-shrink-0 ${topPeriod === period.id ? 'bg-purple-600 text-white' : 'bg-zinc-800 text-zinc-400 active:bg-zinc-700'}`}
                >
                  {period.label}
                </button>
              ))}
            </div>

            {topLoading ? (
              <div className="flex items-center justify-center py-8">
                <Loader2 className="w-5 h-5 animate-spin text-zinc-500" />
              </div>
            ) : topTracks.length > 0 ? (
              <div className="space-y-1">
                {topTracks.map((track: any, i: number) => (
                  <div key={track.id} className="flex items-center gap-2 p-2.5 rounded-lg bg-zinc-900">
                    <span className="text-xs w-5 text-center font-bold text-zinc-500 flex-shrink-0">{i + 1}</span>
                    <div className="w-9 h-9 rounded overflow-hidden bg-zinc-800 flex-shrink-0">
                      <PlexImg thumb={track.thumb} alt={track.title} size={80} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm truncate">{track.title}</p>
                      <p className="text-[10px] text-zinc-500 truncate">{track.artistName}</p>
                    </div>
                    <span className="text-[10px] text-zinc-600 font-mono flex-shrink-0">{track.playCount}x</span>
                    <AddButton item={track} small />
                  </div>
                ))}
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center py-12 text-zinc-500">
                <BarChart3 className="w-10 h-10 mb-2" />
                <p className="text-sm">No plays yet</p>
              </div>
            )}
          </div>
        )}
      </div>

      {tab !== 'playing' && currentTrack && (
        <button
          onClick={() => setTab('playing')}
          className="flex items-center gap-3 px-4 py-3 bg-zinc-900 border-t border-zinc-800 flex-shrink-0 active:bg-zinc-800 transition-colors text-left"
        >
          <div className="w-10 h-10 rounded overflow-hidden bg-zinc-800 flex-shrink-0">
            <PlexImg thumb={currentTrack.thumb} alt={currentTrack.title} size={80} />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium truncate">{currentTrack.title}</p>
            <p className="text-xs text-zinc-500 truncate">{currentTrack.artistName}</p>
          </div>
          <div className="flex items-center gap-2 flex-shrink-0">
            <span className={`w-2 h-2 rounded-full ${isPlaying ? 'bg-green-400' : 'bg-zinc-600'}`} />
            {isPlaying ? <Pause className="w-4 h-4 text-zinc-400" /> : <Play className="w-4 h-4 text-zinc-400" />}
          </div>
        </button>
      )}
    </div>
  );
}

export default function MobilePage() {
  return (
    <PlayerProvider>
      <MobilePageInner />
    </PlayerProvider>
  );
}
