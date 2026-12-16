import { useId, useState } from 'react';
import { createNavigatorCode, decodeNavigatorCode, importNavigator } from '../../utils/navigatorCode.ts';
import type { NavigatorExport } from '../../utils/navigatorCode.ts';
import { playUiTap } from '../../utils/soundEffects.ts';
import { summarizeNavigator } from '../../utils/trophies.ts';
import { GameIcon } from '../hud/GameIcons.tsx';

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function describeNavigator(data: NavigatorExport): string {
  const { rank, tierTotal } = summarizeNavigator(data);
  return [
    data.profile.name || 'Navegante sin nombre',
    rank.name,
    count(data.record.played, 'partida', 'partidas'),
    count(data.record.wins, 'victoria', 'victorias'),
    count(tierTotal, 'nivel de trofeo', 'niveles de trofeo'),
  ].join(' · ');
}

/** Carries the profile to another device as a line of text, without an account. */
export function NavigatorCodePanel({ onImported }: { readonly onImported: () => void }) {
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
      <h3 id={`${id}-title`}>Código de Navegante</h3>
      <p>
        Lleva tu perfil a otro navegador, móvil u ordenador: genera el código aquí y pégalo allí. No hace falta
        registrarse.
      </p>
      <button type="button" className="option-btn code-btn" onClick={() => void generate()}>
        <GameIcon name="share" size={17} />
        Generar y copiar mi código
      </button>
      {code && (
        <>
          <textarea
            className="code-field"
            readOnly
            rows={3}
            value={code}
            aria-label="Tu Código de Navegante"
            onFocus={(event) => event.target.select()}
          />
          <p className="code-note" role="status">
            {copyState === 'copied'
              ? 'Copiado. Guarda solo lo conseguido hasta ahora: genera otro cuando avances.'
              : 'Selecciona el código y cópialo.'}
          </p>
        </>
      )}

      <label htmlFor={`${id}-paste`}>Cargar un código de otro dispositivo</label>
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
          ? 'Perfil cargado en este dispositivo.'
          : decoded === null
            ? 'Se combina con lo que ya tengas aquí: de cada marca queda la mejor y no se pierde nada.'
            : decoded.ok
              ? describeNavigator(decoded.data)
              : decoded.error}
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
          Cargar este perfil
        </button>
      )}
    </section>
  );
}
