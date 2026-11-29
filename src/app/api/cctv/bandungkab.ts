import type { CctvCamera } from './types';

/**
 * Kabupaten Bandung CCTV (Dishub) from `dishub.bandungkab.go.id/cctv/`.
 *
 * The page has no API; the cameras are one inline array,
 * `const cctvData = [{ id, name, code, owner, coordinates: [lat, lng], streamUrl }, …]`.
 * Streams are HLS on cctv.bandungkab.go.id with `Access-Control-Allow-Origin: *`,
 * so the browser plays them directly. Each stream's last path key is the stable id;
 * the page's numeric id is only the array position.
 */

const PAGE = 'https://dishub.bandungkab.go.id/cctv/';
const STREAM_HOST = 'cctv.bandungkab.go.id';

const ENTRY = /\{\s*id:\s*\d+,\s*name:\s*"([^"]*)",\s*code:\s*"[^"]*",\s*owner:\s*"([^"]*)",\s*coordinates:\s*\[\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*\],\s*streamUrl:\s*"([^"]*)"\s*\}/g;

export function bandungKabCamera(name: string, owner: string, lat: number, lng: number, streamUrl: string): CctvCamera | null {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < -12 || lat > 7 || lng < 94 || lng > 142) return null;
  let url: URL;
  try {
    url = new URL(streamUrl);
  } catch {
    return null;
  }
  // Only the regency's own stream server: the page is not ours, so neither is any host it names.
  if (url.protocol !== 'https:' || url.hostname !== STREAM_HOST || !url.pathname.endsWith('.m3u8')) return null;
  const key = url.pathname.split('/').at(-2);
  if (!key) return null;
  const label = name.trim() || 'CCTV Kab. Bandung';
  const by = owner.trim();
  return {
    id: `bandungkab-${key}`,
    lat,
    lng,
    name: by && by !== 'Dishub' ? `${label} · ${by}` : label,
    city: 'Kabupaten Bandung',
    country: 'Indonesia',
    source: 'Dishub Kab. Bandung',
    stream_url: url.toString(),
    stream_type: 'hls',
    external_url: PAGE,
  };
}

/** Read every camera out of the page's inline `cctvData` array. */
export function parseBandungKab(html: string): CctvCamera[] {
  const cameras: CctvCamera[] = [];
  const seen = new Set<string>();
  for (const m of html.matchAll(ENTRY)) {
    const camera = bandungKabCamera(m[1], m[2], Number(m[3]), Number(m[4]), m[5]);
    if (camera && !seen.has(camera.id)) {
      seen.add(camera.id);
      cameras.push(camera);
    }
  }
  return cameras;
}

/** Throws on failure so the source cache keeps the last good list instead of caching []. */
export async function fetchBandungKabCameras(): Promise<CctvCamera[]> {
  const response = await fetch(PAGE, {
    headers: { 'User-Agent': 'Mozilla/5.0' },
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) throw new Error(`Kab. Bandung HTTP ${response.status}`);
  const cameras = parseBandungKab(await response.text());
  if (!cameras.length) throw new Error('Kab. Bandung: page returned no cameras (layout changed?)');
  return cameras;
}
