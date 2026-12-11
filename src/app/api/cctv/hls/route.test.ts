import { describe, expect, it } from 'vitest';
import { readCapped } from '@/lib/read-capped';

const stream = (text: string) => new Response(text).body!;

describe('readCapped', () => {
  it('returns the body under the cap and null over it', async () => {
    expect(await readCapped(stream('#EXTM3U'), 100)).toBe('#EXTM3U');
    expect(await readCapped(stream('x'.repeat(101)), 100)).toBeNull();
  });
});
