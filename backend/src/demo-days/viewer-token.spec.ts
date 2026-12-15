import { DemoDayStatus } from '../generated/prisma/enums.js';
import { canJoin, canLike, joinCodeMatches } from './demo-day.rules.js';
import { cleanViewerName, hashViewerToken, newViewerToken } from './viewer-token.js';

describe('viewer tokens', () => {
  it('are long, random and URL-safe', () => {
    const a = newViewerToken();
    const b = newViewerToken();
    expect(a).not.toBe(b);
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it('hash deterministically and never equal the raw token', () => {
    const token = newViewerToken();
    expect(hashViewerToken(token)).toBe(hashViewerToken(token));
    expect(hashViewerToken(token)).not.toBe(token);
    expect(hashViewerToken(token)).toHaveLength(64);
  });
});

describe('cleanViewerName', () => {
  it('trims and collapses whitespace', () => {
    expect(cleanViewerName('  Aisha   K.  ')).toBe('Aisha K.');
  });

  it('removes control characters and line breaks', () => {
    expect(cleanViewerName('Ali\u0000ce\n\tB\u0007ob')).toBe('Alice Bob');
  });

  it('keeps non-Latin names intact', () => {
    expect(cleanViewerName('Айгерим')).toBe('Айгерим');
  });

  it('returns empty for whitespace-only input', () => {
    expect(cleanViewerName(' \n\t ')).toBe('');
  });
});

describe('viewer rules', () => {
  it('lets viewers join before and during voting only', () => {
    expect(canJoin(DemoDayStatus.draft)).toBe(false);
    expect(canJoin(DemoDayStatus.published)).toBe(true);
    expect(canJoin(DemoDayStatus.voting_open)).toBe(true);
    expect(canJoin(DemoDayStatus.voting_closed)).toBe(false);
  });

  it('allows likes only while voting is open', () => {
    expect(canLike(DemoDayStatus.published)).toBe(false);
    expect(canLike(DemoDayStatus.voting_open)).toBe(true);
    expect(canLike(DemoDayStatus.voting_closed)).toBe(false);
  });

  it('matches join codes regardless of case and padding', () => {
    expect(joinCodeMatches('CF3CVG', ' cf3cvg ')).toBe(true);
    expect(joinCodeMatches('CF3CVG', 'CF3CVH')).toBe(false);
    expect(joinCodeMatches('CF3CVG', '')).toBe(false);
  });
});
