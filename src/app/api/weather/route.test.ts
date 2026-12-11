import { describe, it, expect, vi, beforeEach } from 'vitest';
import { clearSourceCache } from '@/lib/sourceCache';

vi.mock('@/lib/stealthFetch', () => ({ stealthFetch: vi.fn(), stealthHeaders: vi.fn(() => ({})) }));
import { stealthFetch } from '@/lib/stealthFetch';
import { loadEvents } from './route';

const GDACS_XML = `<rss><channel><item><title>Flood in X</title><gdacs:eventtype>FL</gdacs:eventtype>
<geo:lat>1.5</geo:lat><geo:long>100.5</geo:long><gdacs:eventid>7</gdacs:eventid><gdacs:episodeid>1</gdacs:episodeid>
<gdacs:alertlevel>Orange</gdacs:alertlevel><link>https://www.gdacs.org/x</link><pubDate>Wed, 09 Dec 2026 00:00:00 GMT</pubDate></item></channel></rss>`;
const EONET = { events: [{ id: 'E1', title: 'Storm', categories: [{ id: 'severeStorms' }], geometry: [{ type: 'Point', coordinates: [110, -7], date: '2026-12-09T00:00:00Z' }] }] };

function upstreams(gdacsOk: boolean) {
  vi.mocked(stealthFetch).mockImplementation(async (url: string | URL | Request) =>
    !String(url).includes('gdacs') ? Response.json(EONET)
      : gdacsOk ? new Response(GDACS_XML) : Promise.reject(new Error('timeout')));
}

beforeEach(() => {
  vi.useFakeTimers();
  clearSourceCache();
  vi.stubGlobal('fetch', vi.fn(async () => Response.json([])));
});

describe('weather fallback for EONET and GDACS', () => {
  it('keeps the last good GDACS events while EONET still answers', async () => {
    upstreams(true);
    const first = await loadEvents();
    expect(first.map(e => e.provider).sort()).toEqual(['GDACS', 'NASA EONET']);

    upstreams(false);
    vi.advanceTimersByTime(4 * 60_000); // past the 3-minute cache
    expect((await loadEvents()).map(e => e.provider).sort()).toEqual(['GDACS', 'NASA EONET']);

    vi.advanceTimersByTime(60 * 60_000); // a fallback older than an hour is dropped
    expect((await loadEvents()).map(e => e.provider)).toEqual(['NASA EONET']);
  });
});
