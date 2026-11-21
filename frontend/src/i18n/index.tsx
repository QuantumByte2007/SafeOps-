/**
 * Texts are dictionary keys: t('counter.callNext'). The words that depend on the organization
 * type are placeholders inside the texts: {customer}, {site}, {counter}... A capital first letter
 * ({Customer}) gives a capitalized word. Values passed by the screen ({name}, {n}) win over them.
 *
 * Only French exists. Arabic is planned: add ar.ts with the same keys, then switch LOCALE and DIR.
 */
import { createContext, useContext, type ReactNode } from 'react';
import type { OrgType } from '../api';
import { ApiError } from '../api';
import { fr, frVocabulary, type TKey, type Vocabulary } from './fr';

export type { TKey };
export const LOCALE = 'fr-FR';
export const DIR: 'ltr' | 'rtl' = 'ltr';

type Params = Record<string, string | number>;
export type T = (key: TKey, params?: Params) => string;

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function translate(type: OrgType, key: TKey, params: Params = {}): string {
  const words = frVocabulary[type];
  return fr[key].replace(/\{(\w+)\}/g, (match, name: string) => {
    if (name in params) return String(params[name]);
    // {CUSTOMER}: the whole word in capitals (table headers, eyebrows)
    if (name.length > 1 && name === name.toUpperCase()) {
      const upper = words[name.toLowerCase() as keyof Vocabulary];
      return upper === undefined ? match : upper.toUpperCase();
    }
    const lower = (name.charAt(0).toLowerCase() + name.slice(1)) as keyof Vocabulary;
    const word = words[lower];
    if (word === undefined) return match;
    return name === lower ? word : capitalize(word);
  });
}

const VocabularyContext = createContext<OrgType>('counter');

/** Sets the organization type whose words the screens below use. */
export function VocabularyProvider({ type, children }: { type: OrgType; children: ReactNode }) {
  return <VocabularyContext.Provider value={type}>{children}</VocabularyContext.Provider>;
}

export function useT(): T {
  const type = useContext(VocabularyContext);
  return (key, params) => translate(type, key, params);
}

/** Server refusals arrive as stable codes; the sentence comes from the dictionary. */
export function errorText(t: T, error: unknown): string {
  if (error instanceof ApiError) return t(`error.${error.code}` as TKey);
  return t('error.unknown');
}

export const formatDate = (iso: string, style: 'long' | 'short' = 'long') =>
  new Date(iso).toLocaleDateString(LOCALE, style === 'long' ? { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' } : { day: 'numeric', month: 'short' });
export const formatTime = (iso: string) => new Date(iso).toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit' });
export const formatDay = (isoDay: string) => formatDate(`${isoDay}T12:00:00`);
