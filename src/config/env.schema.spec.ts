import { ConfigValidationError, parseEnv } from './env.schema.js';
import { Secret } from './secret.js';

describe('parseEnv', () => {
  it('applies the documented defaults and runs the fake client without a key', () => {
    const config = parseEnv({});
    expect(config.PORT).toBe(3000);
    expect(config.CLAUDE_MODEL).toBe('claude-sonnet-5-5');
    expect(config.llmMode).toBe('fake');
    expect(config.CORS_ORIGIN).toEqual(['http://localhost:4200']);
    expect(config.TRUST_PROXY).toBe(false);
    expect(config.CLAUDE_JUDGE_MODEL).toBe(config.CLAUDE_MODEL);
  });

  it('selects the live client when a key is present', () => {
    const config = parseEnv({ ANTHROPIC_API_KEY: 'test-key-value' });
    expect(config.llmMode).toBe('live');
    expect(config.ANTHROPIC_API_KEY).toBeInstanceOf(Secret);
  });

  it('fails fast when LLM_MODE=live has no key, without printing values', () => {
    expect(() => parseEnv({ LLM_MODE: 'live' })).toThrow(ConfigValidationError);
    expect(() => parseEnv({ LLM_MODE: 'live' })).toThrow(/ANTHROPIC_API_KEY/);
  });

  it('treats empty strings as unset (as in .env.example)', () => {
    const config = parseEnv({ ANTHROPIC_API_KEY: '', PORT: '' });
    expect(config.llmMode).toBe('fake');
    expect(config.PORT).toBe(3000);
  });

  it('rejects a wildcard CORS origin', () => {
    expect(() => parseEnv({ CORS_ORIGIN: '*' })).toThrow(/CORS_ORIGIN/);
  });

  it('accepts several explicit origins and a proxy hop count', () => {
    const config = parseEnv({
      CORS_ORIGIN: 'https://a.example.com, http://localhost:4200',
      TRUST_PROXY: '1',
    });
    expect(config.CORS_ORIGIN).toEqual(['https://a.example.com', 'http://localhost:4200']);
    expect(config.TRUST_PROXY).toBe(1);
  });

  it('rejects invalid numbers and names the variable, never the value', () => {
    let message = '';
    try {
      parseEnv({ PORT: 'not-a-number', ANTHROPIC_API_KEY: 'super-secret-value' });
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toContain('PORT');
    expect(message).not.toContain('super-secret-value');
  });

  it('never exposes the key through JSON or string conversion', () => {
    const config = parseEnv({ ANTHROPIC_API_KEY: 'super-secret-value' });
    expect(JSON.stringify(config)).not.toContain('super-secret-value');
    expect(String(config.ANTHROPIC_API_KEY)).toBe('[redacted]');
    expect(config.ANTHROPIC_API_KEY?.reveal()).toBe('super-secret-value');
  });
});
