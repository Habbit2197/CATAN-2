import { readdirSync, readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CAPTAINS as CORE_CAPTAINS } from '../core/captains.ts';
import { CAMPAIGN_CHAPTERS, CAPTAINS, ENCLAVES, TEAMS, TIDES } from './game.ts';
import { detectLanguage, DICTIONARIES, getLanguage, getT, setLanguage, showName, withoutArticle } from './index.ts';
import { TROPHIES } from '../utils/trophies.ts';

const { es, en } = DICTIONARIES;

/** Every text by its path; the ones with holes, filled in. */
function flatten(node: unknown, path = ''): Map<string, string> {
  const texts = new Map<string, string>();
  if (typeof node === 'string') texts.set(path, node);
  else if (typeof node === 'function') {
    const fill = node as (...args: string[]) => string;
    texts.set(`${path}()`, fill('§0', '§1', '§2', '§3'));
  } else {
    for (const [key, value] of Object.entries(node as object)) {
      for (const [at, text] of flatten(value, path ? `${path}.${key}` : key)) texts.set(at, text);
    }
  }
  return texts;
}

const texts = { es: flatten(es), en: flatten(en) };
// These work the figure out
const ORDINAL = 'victory.ordinal()';

afterEach(() => setLanguage('es'));

describe('dictionaries', () => {
  it('have the same keys in Spanish and English', () => {
    expect(texts.es.size).toBeGreaterThan(600);
    expect([...texts.en.keys()].filter((key) => !texts.es.has(key))).toEqual([]);
    expect([...texts.es.keys()].filter((key) => !texts.en.has(key))).toEqual([]);
  });

  it('leave no text empty', () => {
    for (const table of Object.values(texts)) {
      expect([...table].filter(([, text]) => text.trim() === '').map(([key]) => key)).toEqual([]);
    }
  });

  it('fill the same holes in both languages', () => {
    const holes = (text: string) => [...new Set(text.match(/§\d/g) ?? [])].sort().join();
    const different = [...texts.es].filter(
      ([key, text]) => key !== ORDINAL && holes(text) !== holes(texts.en.get(key)!),
    );
    expect(different.map(([key]) => key)).toEqual([]);
  });

  it('leave no Spanish in the English one', () => {
    const spanish = /[áéíóúñ¿¡«»]|\b(el|la|los|las|de|del|que|con|para|una|tu|tus|PV|IA)\b/i;
    expect([...texts.en].filter(([, text]) => spanish.test(text))).toEqual([]);
  });

  it('start and end each text with the same spaces', () => {
    const edges = (text: string) => `${text.startsWith(' ')}${text.endsWith(' ')}`;
    expect([...texts.es].filter(([key, text]) => edges(text) !== edges(texts.en.get(key)!))).toEqual([]);
  });

  it('are the only place with texts for the player', () => {
    const root = new URL('..', import.meta.url);
    // They read the raw messages of the match, or are translated on the way to the screen
    const raw = ['GameIcons.tsx', 'logCategory.ts', 'playedCard.ts', 'navigatorCode.ts', 'useMultiplayerGame.ts'];
    const files = ['components', 'utils', 'hooks']
      .flatMap((dir) => (readdirSync(new URL(dir, root), { recursive: true }) as string[]).map((file) => `${dir}/${file}`))
      .concat('App.tsx')
      .filter((file) => /\.tsx?$/.test(file) && !file.includes('.test.') && !raw.some((name) => file.endsWith(name)));
    const allowed = /Aceptó|Sofía \(IA\)|Español|\bKharos\b/;
    // Words between tags, or alone on their line
    const loose = /\w>\s*[A-Za-z]{3,}[^<>={}()]*<\/|^\s+[A-Z][A-Za-z]{2,}( [A-Za-z]+)*$/;
    const found = files.flatMap((file) =>
      readFileSync(new URL(file, root), 'utf8')
        .replace(/\/\*[\s\S]*?\*\/|(^|\s)\/\/.*$/gm, '')
        .split('\n')
        .filter((line) => (/[áéíóúñÁÉÍÓÚÑ¿¡«]/.test(line) || loose.test(line)) && !allowed.test(line))
        .map((line) => `${file}: ${line.trim()}`),
    );
    expect(files.length).toBeGreaterThan(40);
    expect(found).toEqual([]);
  });
});

describe('language', () => {
  it('prefers the saved choice and otherwise asks the browser', () => {
    expect(detectLanguage('en', 'es-ES')).toBe('en');
    expect(detectLanguage('es', 'en-US')).toBe('es');
    expect(detectLanguage(null, 'es-MX')).toBe('es');
    expect(detectLanguage(null, 'ca-ES')).toBe('es');
    expect(detectLanguage(null, 'en-GB')).toBe('en');
    expect(detectLanguage(null, 'de-DE')).toBe('en');
    expect(detectLanguage('klingon', 'fr')).toBe('en');
    expect(detectLanguage(null, undefined)).toBe('es');
  });

  it('is kept on the device', () => {
    const setItem = vi.fn();
    vi.stubGlobal('window', { localStorage: { setItem } });
    setLanguage('en');
    expect(setItem).toHaveBeenCalledWith('kharos_lang', 'en');
    expect(getLanguage()).toBe('en');
    expect(getT().app.name).toBe('Kharos: Obsidian Isles');
    vi.unstubAllGlobals();
  });

  it('changes the tables already loaded, and not those of the rules', () => {
    expect([CAPTAINS.merchant.name, TIDES.calm.name, TEAMS.amber.name]).toEqual(['El Mercader', 'Aguas Calmas', 'Equipo Ámbar']);
    setLanguage('en');
    expect([CAPTAINS.merchant.name, TIDES.calm.name, TEAMS.amber.name]).toEqual(['The Merchant', 'Calm Waters', 'Team Amber']);
    expect([ENCLAVES.market.name, ENCLAVES.fortress.name, ENCLAVES.shipyard.name]).toEqual(['Merchant Guild', 'Coastal Fortress', 'Shipyard']);
    expect(CAMPAIGN_CHAPTERS[0].title).toBe('The Landing');
    expect(TROPHIES[0].title).toBe('Lord of the Enclaves');
    expect(CORE_CAPTAINS.merchant.name).toBe('El Mercader');
  });

  it('shows names as each language writes them', () => {
    expect(showName('Mateo (IA)')).toBe('Mateo (IA)');
    expect(withoutArticle('La Cartógrafa')).toBe('Cartógrafa');
    setLanguage('en');
    expect(showName('Mateo (IA)')).toBe('Mateo (AI)');
    expect(withoutArticle('The Cartographer')).toBe('Cartographer');
    expect([1, 2, 3, 4, 11, 22].map((n) => getT().victory.ordinal(n))).toEqual(['1st', '2nd', '3rd', '4th', '11th', '22nd']);
  });
});
