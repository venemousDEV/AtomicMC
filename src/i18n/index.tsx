// Tiny i18n setup: a React context with the current language and a `t()`
// function, plus localStorage persistence. English is the base dictionary;
// other languages only need the keys they translate (missing keys fall back
// to English), so a new language can start incomplete and grow.
//
// To add a language:
//  1. create `src/i18n/<code>.ts` with `export const <code>: Partial<Dictionary> = {...}`,
//  2. add it to `dictionaries` and `LANGUAGES` below.

import {
  createContext,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import { en, type Dictionary, type MessageKey } from "./en";

export { en, type Dictionary, type MessageKey } from "./en";

/** Codes of the languages the launcher ships with. */
export type Language = "en";

/** Every dictionary, by language code. English is complete; the rest may be partial. */
const dictionaries: Record<Language, Partial<Dictionary>> = { en };

/** Languages shown in the settings dropdown (label in its own language). */
export const LANGUAGES: ReadonlyArray<{ id: Language; label: string }> = [
  { id: "en", label: "English" },
];

/** localStorage key that stores the chosen language. */
const LANGUAGE_KEY = "atomicmc-language";

/** Reads the stored language; anything unknown falls back to English. */
export function getStoredLanguage(): Language {
  try {
    const stored = localStorage.getItem(LANGUAGE_KEY) as Language | null;
    return stored !== null && stored in dictionaries ? stored : "en";
  } catch {
    // Storage can be blocked; English is a safe default.
    return "en";
  }
}

/** What `t()` fills in for `{placeholders}` in a string. */
export type Vars = Record<string, string | number>;

interface I18nValue {
  /** The language currently shown. */
  language: Language;
  /** Switches the language and remembers the choice. */
  setLanguage: (language: Language) => void;
  /**
   * Returns the text for a key in the current language (English fallback).
   * `{name}` placeholders in the text are replaced by the `vars` values.
   */
  t: (key: MessageKey, vars?: Vars) => string;
}

const I18nContext = createContext<I18nValue | null>(null);

/** Translates one key in one language, with English as the fallback. */
function translate(language: Language, key: MessageKey, vars?: Vars): string {
  let text: string = dictionaries[language][key] ?? en[key];
  if (vars !== undefined) {
    // `split/join` instead of `replaceAll`: the TS lib target predates it.
    for (const [name, value] of Object.entries(vars)) {
      text = text.split(`{${name}}`).join(String(value));
    }
  }
  return text;
}

/** Provides the language + `t()` to the whole app (mounted once in App.tsx). */
export function I18nProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<Language>(getStoredLanguage);

  const value = useMemo<I18nValue>(
    () => ({
      language,
      setLanguage: (next) => {
        setLanguageState(next);
        try {
          localStorage.setItem(LANGUAGE_KEY, next);
        } catch {
          // Not being able to remember the choice is not worth failing over.
        }
      },
      t: (key, vars) => translate(language, key, vars),
    }),
    [language],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

/** Hook for components: `const { t, language, setLanguage } = useI18n();` */
export function useI18n(): I18nValue {
  const value = useContext(I18nContext);
  if (value === null) {
    throw new Error("useI18n must be used inside <I18nProvider>");
  }
  return value;
}
