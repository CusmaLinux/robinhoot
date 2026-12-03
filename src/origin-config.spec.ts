import { corsOptions } from './cors.config';

describe('Production origin configuration', () => {
  const original = process.env;
  afterEach(() => {
    process.env = original;
  });
  it('fails startup configuration when production has no explicit UI origin', () => {
    process.env = { ...original, NODE_ENV: 'production' };
    delete process.env.CORS_ORIGIN;
    expect(() => corsOptions()).toThrow('CORS_ORIGIN');
  });
  it.each([
    '',
    '*',
    'null',
    'https://*.pages.dev',
    'https://robinhoot-ui.pages.dev/',
    'https://ui.example/path',
    'https://user:secret@ui.example',
    'https://ui.example?x=1',
    'https://ui.example#x',
    'file:///tmp',
    'https://ui.example,',
  ])('rejects invalid explicit allowlist %s', (configured) => {
    process.env = {
      ...original,
      NODE_ENV: 'production',
      CORS_ORIGIN: configured,
    };
    expect(() => corsOptions()).toThrow('CORS_ORIGIN');
  });
});
