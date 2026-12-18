import { describe, expect, it } from 'vitest';
import { DEV_SERVER_URL, resolveServerUrl } from './serverUrl.ts';

const PROD = { isProduction: true, pageProtocol: 'https:' };
const DEV = { isProduction: false, pageProtocol: 'http:' };

describe('resolveServerUrl', () => {
  it('falls back to localhost only in development', () => {
    expect(resolveServerUrl(undefined, DEV)).toEqual({ url: DEV_SERVER_URL, problem: null });
    expect(resolveServerUrl('  ', DEV)).toEqual({ url: DEV_SERVER_URL, problem: null });
    expect(resolveServerUrl(undefined, PROD)).toEqual({ url: null, problem: 'missing' });
    expect(resolveServerUrl('', PROD)).toEqual({ url: null, problem: 'missing' });
  });

  it('drops the slashes and spaces at the end', () => {
    expect(resolveServerUrl(' https://kharos.onrender.com/ ', PROD)).toEqual({
      url: 'https://kharos.onrender.com',
      problem: null,
    });
    expect(resolveServerUrl('https://host.example/api//', PROD).url).toBe('https://host.example/api');
  });

  it('reads ws(s) as http(s)', () => {
    expect(resolveServerUrl('wss://kharos.onrender.com', PROD).url).toBe('https://kharos.onrender.com');
  });

  it('warns about an http server behind an https page', () => {
    expect(resolveServerUrl('http://kharos.onrender.com', PROD)).toEqual({
      url: 'http://kharos.onrender.com',
      problem: 'mixed',
    });
    expect(resolveServerUrl('http://192.168.1.10:3001', DEV).problem).toBeNull();
  });

  it('rejects what is not an address', () => {
    expect(resolveServerUrl('kharos.onrender.com', PROD)).toEqual({ url: null, problem: 'invalid' });
    expect(resolveServerUrl('ftp://kharos.onrender.com', PROD)).toEqual({ url: null, problem: 'invalid' });
  });
});
