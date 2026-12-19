// Translation. The English text is the key: `t("Add folder")` returns the
// Arabic entry when the language is Arabic and the text itself otherwise, so
// a missing translation shows English instead of a blank. `{name}` in a text
// is filled from the second argument.
//
// The language lives in the web view's storage, like the theme, because it is
// needed before the first paint. Changing it reloads the page,
// so plain `t()` calls anywhere pick the new language up.

import { createElement, Fragment, useSyncExternalStore, type ReactNode } from "react";
import { ar } from "./ar";

export type Lang = "en" | "ar";
export type LangPref = Lang | "system";

const KEY = "qorvii.lang";
const dictionaries: Record<Lang, Record<string, string>> = { en: {}, ar };
const listeners = new Set<() => void>();

function systemLang(): Lang {
  return navigator.language.toLowerCase().startsWith("ar") ? "ar" : "en";
}

function readPref(): LangPref {
  const v = localStorage.getItem(KEY);
  return v === "en" || v === "ar" ? v : "system";
}

let pref = readPref();
let lang: Lang = pref === "system" ? systemLang() : pref;

/** Applies the language to the page: the reading direction and `lang`. */
function apply() {
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
}
apply();

export function getLang(): Lang {
  return lang;
}

export function getLangPref(): LangPref {
  return pref;
}

export function setLangPref(next: LangPref) {
  pref = next;
  if (next === "system") localStorage.removeItem(KEY);
  else localStorage.setItem(KEY, next);
  lang = next === "system" ? systemLang() : next;
  apply();
  listeners.forEach((l) => l());
  window.location.reload();
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useLangPref(): LangPref {
  return useSyncExternalStore(subscribe, getLangPref);
}

export function isRtl() {
  return lang === "ar";
}

/** The locale for dates and numbers. Arabic keeps Latin digits, as the rest of the app. */
export function locale() {
  return lang === "ar" ? "ar-u-nu-latn" : undefined;
}

export type Vars = Record<string, string | number>;

/** `t` for a text whose meaning depends on where it is shown: the Arabic entry is `context|text`. */
export function tc(context: string, text: string): string {
  return dictionaries[lang][`${context}|${text}`] ?? t(text);
}

export function t(text: string, vars?: Vars): string {
  const out = dictionaries[lang][text] ?? text;
  if (!vars) return out;
  return out.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}

/** Like `t`, but a `{name}` can be filled with elements: `tx("Press {key}", { key: <kbd>K</kbd> })`. */
export function tx(text: string, vars: Record<string, ReactNode>): ReactNode {
  const out = dictionaries[lang][text] ?? text;
  const parts = out.split(/\{(\w+)\}/g);
  return createElement(
    Fragment,
    null,
    ...parts.map((p, i) => (i % 2 === 1 && p in vars ? createElement(Fragment, { key: i }, vars[p]) : p)),
  );
}
