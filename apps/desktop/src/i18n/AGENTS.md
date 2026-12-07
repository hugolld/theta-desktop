# Desktop i18n

The desktop app ships its own translation layer under `apps/desktop/src/i18n/`, with
no i18n framework and no build step. English is the source of truth and the fallback:
a key a locale leaves out renders in English.

## Files

- `messages/en.ts` defines the key set (`MessageKey` is derived from it); each
  `messages/<tag>.ts` is a `Partial<Messages>` copy.
- `catalog.ts` is the locale registry — the only place a language is declared.
- `translate.ts` and `plural.ts` do the pure translation and the CLDR plural
  categories; `index.tsx` is the React binding (`I18nProvider`, `useI18n()`).

## Adding copy

1. Add the key to `messages/en.ts`; other locales render the English copy until a
   translator adds the key.
2. Call `t("area.thing")` or `const { t } = useTranslation()`. `t()` accepts only keys
   that exist in `en.ts`, so a typo fails `tsc`.
3. Keys are dotted and flat, grouped by surface: `settings.notifications.*`.

## Adding a language

Scaffold with `pnpm i18n:new fr "Français"` and translate the generated
`messages/fr.ts`; delete any entry you do not translate rather than leaving it in
English. `pnpm i18n:check` lists missing or English-reading keys — it is a report,
not a gate.

## Conventions

- Labels are written in the language itself: `"简体中文"`, not `"Chinese"`.
- Match system tags through `languageTagParts()` (`{ primary, script, region }`), not
  `startsWith`, so a script-sensitive locale (`zh-Hant`, `sr-Latn`) can claim its own
  tags. A script- or region-specific locale (`zh-Hant`, `pt-PT`) must sit ahead of the
  broader one in `LOCALES` and match on `script` or `region`, since the first match wins.
- Set `dir: "rtl"` on the `LOCALES` entry for a right-to-left language; the provider
  mirrors it onto `<html dir>`.
- Do not call `toLocaleString()` / `toLocaleDateString()` without a locale, and do not
  hardcode `"en-US"`. Those follow Chromium's UI language, which can disagree with the
  language the app is showing. Pass `locale` from `useTranslation()` to `Intl`.

## Coverage

Translated: Settings (every section and its navigation) and the shell around it
(`src/app/secondary-surface.tsx`). Still English: every other renderer surface, and
the Electron main process (native menus, dialogs, OS notifications).
