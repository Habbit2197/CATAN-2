import { useId, useState } from 'react';
import { createNavigatorCode, decodeNavigatorCode, importNavigator } from '../../utils/navigatorCode.ts';
import type { NavigatorExport } from '../../utils/navigatorCode.ts';
import { playUiTap } from '../../utils/soundEffects.ts';
import { summarizeNavigator } from '../../utils/trophies.ts';
import { GameIcon } from '../hud/GameIcons.tsx';
import { getT, useT } from '../../i18n/index.ts';
import { localizeMessage } from '../../i18n/messages.ts';

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function describeNavigator(data: NavigatorExport): string {
  const t = getT();
  const { rank, tierTotal } = summarizeNavigator(data);
  return [
    data.profile.name || t.navigatorCode.nameless,
    rank.name,
    count(data.record.played, t.navigatorCode.match, t.navigatorCode.matches),
    count(data.record.wins, t.navigatorCode.win, t.navigatorCode.wins),
    count(tierTotal, t.navigatorCode.tier, t.navigatorCode.tiers),
  ].join(' · ');
}

/** Carries the profile to another device as a line of text, without an account. */
export function NavigatorCodePanel({ onImported }: { readonly onImported: () => void }) {
  const t = useT();
  const id = useId();
  const [code, setCode] = useState<string | null>(null);
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'manual'>('idle');
  const [pasted, setPasted] = useState('');
  const [isDone, setIsDone] = useState(false);
  const decoded = pasted.trim() === '' ? null : decodeNavigatorCode(pasted);

  const generate = async () => {
    playUiTap();
    const next = createNavigatorCode();
    setCode(next);
    try {
      await navigator.clipboard.writeText(next);
      setCopyState('copied');
    } catch {
      // Without permission for the clipboard, the code is on screen to be copied by hand
      setCopyState('manual');
    }
  };

  return (
    <section className="navigator-code" aria-labelledby={`${id}-title`}>
      <h3 id={`${id}-title`}>{t.navigatorCode.title}</h3>
      <p>
        {t.navigatorCode.intro}
      </p>
      <button type="button" className="option-btn code-btn" onClick={() => void generate()}>
        <GameIcon name="share" size={17} />
        {t.navigatorCode.generate}
      </button>
      {code && (
        <>
          <textarea
            className="code-field"
            readOnly
            rows={3}
            value={code}
            aria-label={t.navigatorCode.yours}
            onFocus={(event) => event.target.select()}
          />
          <p className="code-note" role="status">
            {copyState === 'copied'
              ? t.navigatorCode.copied
              : t.navigatorCode.copyByHand}
          </p>
        </>
      )}

      <label htmlFor={`${id}-paste`}>{t.navigatorCode.load}</label>
      <textarea
        id={`${id}-paste`}
        className="code-field"
        rows={3}
        value={pasted}
        placeholder="KHAROS1-…"
        autoCapitalize="off"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        aria-describedby={`${id}-result`}
        onChange={(event) => {
          setPasted(event.target.value);
          setIsDone(false);
        }}
      />
      <p id={`${id}-result`} className={`code-note ${decoded && !decoded.ok ? 'is-error' : ''}`} role="status">
        {isDone
          ? t.navigatorCode.loaded
          : decoded === null
            ? t.navigatorCode.merge
            : decoded.ok
              ? describeNavigator(decoded.data)
              : localizeMessage(decoded.error)}
      </p>
      {decoded?.ok && !isDone && (
        <button
          type="button"
          className="option-btn code-btn is-active"
          onClick={() => {
            playUiTap();
            importNavigator(decoded.data);
            setPasted('');
            setIsDone(true);
            onImported();
          }}
        >
          <GameIcon name="check" size={17} />
          {t.navigatorCode.loadThis}
        </button>
      )}
    </section>
  );
}
