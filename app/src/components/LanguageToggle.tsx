import { LANGUAGES, setLanguage, useT } from '../i18n/index.ts';
import type { Language } from '../i18n/index.ts';
import { playUiTap } from '../utils/soundEffects.ts';

/** Each language in its own words, for whoever cannot read the other. */
const LANGUAGE_NAMES: Readonly<Record<Language, string>> = { es: 'Español', en: 'English' };

/** ES | EN. Changes the interface at once, without touching the match. */
export function LanguageToggle() {
  const t = useT();
  return (
    <div className="language-toggle" role="group" aria-label={t.app.language}>
      {LANGUAGES.map((id) => (
        <button
          key={id}
          type="button"
          lang={id}
          aria-pressed={t.app.locale === id}
          aria-label={LANGUAGE_NAMES[id]}
          title={LANGUAGE_NAMES[id]}
          onClick={() => {
            playUiTap();
            setLanguage(id);
          }}
        >
          {id.toUpperCase()}
        </button>
      ))}
    </div>
  );
}
