import { describe, expect, it } from 'vitest';
import {
  GITHUB_REPO_URL,
  buildFeedbackUrl,
  hasCustomFeedbackForm,
} from '../config/links';

describe('feedback link builder', () => {
  it('appends tipo, tarjeta, and pack params to a custom Tally/Forms URL', () => {
    const url = buildFeedbackUrl(
      { kind: 'error_frase', cardId: 'ba-001', packId: 'basics-everyday-a2' },
      'https://tally.so/r/demo123?utm_source=pwa',
    );
    const parsed = new URL(url);
    expect(parsed.origin + parsed.pathname).toBe('https://tally.so/r/demo123');
    expect(parsed.searchParams.get('utm_source')).toBe('pwa');
    expect(parsed.searchParams.get('tipo')).toBe('error_frase');
    expect(parsed.searchParams.get('tarjeta')).toBe('ba-001');
    expect(parsed.searchParams.get('pack')).toBe('basics-everyday-a2');
  });

  it('falls back cleanly to a prefilled GitHub Issue URL when no form URL is configured', () => {
    const url = buildFeedbackUrl(
      { kind: 'error_frase', cardId: 'st-002', packId: 'remote-standups' },
      '',
    );
    expect(url.startsWith(`${GITHUB_REPO_URL}/issues/new?`)).toBe(true);
    const parsed = new URL(url);
    expect(parsed.searchParams.get('title')).toContain('st-002');
    expect(parsed.searchParams.get('body')).toContain('`st-002`');
    expect(parsed.searchParams.get('body')).toContain('`remote-standups`');
  });

  it('validates custom feedback URLs strictly and rejects non-http protocols', () => {
    expect(hasCustomFeedbackForm('https://tally.so/r/abc')).toBe(true);
    expect(hasCustomFeedbackForm('')).toBe(false);
    expect(hasCustomFeedbackForm('not-a-url')).toBe(false);
    expect(hasCustomFeedbackForm('javascript:alert(1)')).toBe(false);
    expect(
      buildFeedbackUrl({ kind: 'general' }, 'javascript:alert(1)').startsWith(GITHUB_REPO_URL),
    ).toBe(true);
  });
});
