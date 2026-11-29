import { describe, expect, it } from 'vitest';
import { parseBandungKab } from './bandungkab';

/** Markup copied from dishub.bandungkab.go.id/cctv/ (Nov 2026). */
const entry = (id: number, name: string, owner: string, lat: string, lng: string, url: string) =>
  `{ id: ${id}, name: "${name}", code: "SP", owner: "${owner}", coordinates: [${lat}, ${lng}], streamUrl: "${url}" },\n            `;
const STREAM = 'https://cctv.bandungkab.go.id/crIDWz6HaTfUfMzC6jvNoW4pHTcOB7/hls/dishub01/kRTdYHeHLZ/s.m3u8';

describe('kabupaten bandung cameras', () => {
  it('maps an inline cctvData entry to a direct HLS camera', () => {
    const [camera] = parseBandungKab(`const cctvData = [\n ${entry(1, 'SP PEMDA', 'Dishub', '-7.0241147784790305', '107.5304421355112', STREAM)}];`);
    expect(camera).toEqual({
      id: 'bandungkab-kRTdYHeHLZ',
      lat: -7.0241147784790305,
      lng: 107.5304421355112,
      name: 'SP PEMDA',
      city: 'Kabupaten Bandung',
      country: 'Indonesia',
      source: 'Dishub Kab. Bandung',
      stream_url: STREAM,
      stream_type: 'hls',
      external_url: 'https://dishub.bandungkab.go.id/cctv/',
    });
  });

  it('names the partner when the camera is not Dishub-owned', () => {
    const [camera] = parseBandungKab(entry(9, 'BALEENDAH', 'Diskominfo x Baraya', '-7.0', '107.6', STREAM));
    expect(camera.name).toBe('BALEENDAH · Diskominfo x Baraya');
  });

  it('drops foreign hosts, plain http, non-HLS, coordinates outside Indonesia, and duplicates', () => {
    const html = entry(1, 'Evil', 'Dishub', '-7.0', '107.5', 'https://evil.example/a/b/s.m3u8')
      + entry(2, 'Http', 'Dishub', '-7.0', '107.5', STREAM.replace('https:', 'http:'))
      + entry(3, 'Mp4', 'Dishub', '-7.0', '107.5', STREAM.replace('.m3u8', '.mp4'))
      + entry(4, 'London', 'Dishub', '51.5', '0.1', STREAM)
      + entry(5, 'A', 'Dishub', '-7.0', '107.5', STREAM)
      + entry(6, 'B', 'Dishub', '-7.1', '107.6', STREAM);
    expect(parseBandungKab(html).map(c => c.name)).toEqual(['A']);
  });
});
