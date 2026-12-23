import js from "@eslint/js";
import tseslint from "typescript-eslint";
import reactHooks from "eslint-plugin-react-hooks";
import jsxA11y from "eslint-plugin-jsx-a11y";
import nextPlugin from "@next/eslint-plugin-next";
import globals from "globals";

// W0 (2026-05-28) — six custom rules that enforce the canonical design
// token system from src/styles/tokens.css. See
// docs/operations/2026-05-28-ultra-audit-MASTER-synthesis.md §5.
// Each rule allowlists src/components/ui/ (the canonical primitives),
// src/mockups/ (sandbox), the lint-rule directory, and tailwind.config.ts.
import noRawButton from "./eslint-rules/no-raw-button.mjs";
import noRawInput from "./eslint-rules/no-raw-input.mjs";
import noArbitraryTextPx from "./eslint-rules/no-arbitrary-text-px.mjs";
import noBannedColor from "./eslint-rules/no-banned-color.mjs";
import noLowContrastText from "./eslint-rules/no-low-contrast-text.mjs";
import noArbitraryRadius from "./eslint-rules/no-arbitrary-radius.mjs";
import noArbitraryBgWhite from "./eslint-rules/no-arbitrary-bg-white.mjs";
import noUncheckedSupabaseError from "./eslint-rules/no-unchecked-supabase-error.mjs";
import noEmptyCollectionOnError from "./eslint-rules/no-empty-collection-on-error.mjs";
import noHealthyValueOnError from "./eslint-rules/no-healthy-value-on-error.mjs";
import noRawErrorInConsole from "./eslint-rules/no-raw-error-in-console.mjs";
import noUncheckedPaginatedRead from "./eslint-rules/no-unchecked-paginated-read.mjs";
import clubhouseNoRawValue from "./eslint-rules/clubhouse-no-raw-value.mjs";
import clubhouseInputKeyboard, { FIELD_COMPONENTS as clubhouseFieldComponents } from "./eslint-rules/clubhouse-input-keyboard.mjs";
// D8 (db-tooling-drift) — the .in() PostgREST URL-length trap
// (.claude/rules/database.md). Ratcheted by scripts/audits/supabase-chunk-audit.mjs.
import noUnchunkedInFilter from "./eslint-rules/no-unchunked-in-filter.mjs";
// Import restrictions built from data (the Clubhouse boundary and the legacy
// loggers, plan phase 7b). Flat config replaces `no-restricted-imports` options
// instead of merging them, so every block that sets the rule takes its options
// from here. See the header of that module.
import {
  importRestrictionBase,
  importRestrictionOverrides,
  golfRestrictions,
  clubhouseRestrictions,
} from "./eslint-rules/import-restrictions.mjs";

// Downgrade every `error`-severity rule in a flat-config rules object to
// `warn`. Used by W0 to ship the jsx-a11y recommended set + the six
// custom design-system rules as warnings while Wave 1 sweeps consumer
// code; ratcheted back to `error` after Wave 1 lands lint-clean.
function downgradeErrorsToWarn(rulesObj) {
  const out = {};
  for (const [name, value] of Object.entries(rulesObj)) {
    if (value === "error" || value === 2) {
      out[name] = "warn";
    } else if (Array.isArray(value) && (value[0] === "error" || value[0] === 2)) {
      out[name] = ["warn", ...value.slice(1)];
    } else {
      out[name] = value;
    }
  }
  return out;
}

export default tseslint.config(
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    ignores: [
      "node_modules/**",
      ".next/**",
      "eslint-rules/**",
      // /design-sync tooling (build scripts, preview stories for the claude.ai design system).
      // Built by its own .design-sync/tsconfig.json, never shipped in the app; app-only rules
      // (Fairway primitives, browser globals) do not apply. See .design-sync/NOTES.md.
      ".design-sync/**",
      // Storybook's own setup and stubs: checked by .storybook/tsconfig.json, never shipped in the app.
      ".storybook/**",
      // `.gitignore` line 158 is a blanket `scripts/*.js`, and NOTHING matching
      // it is tracked — every one is a local scratch/workflow file. ESLint was
      // still linting them, so `npm run lint:ratchet` failed on a dev machine
      // with violations that cannot exist in CI (the files aren't in the repo)
      // and cannot be fixed by a PR (a fix couldn't be committed either).
      // Measured 2026-08-26: exactly +12 over baseline, all 12 from a single
      // untracked file. Ignoring them costs no coverage and makes the local
      // ratchet count equal CI's. Keep this pattern identical to the
      // `.gitignore` line — `scripts/*.js`, not `scripts/**/*.js`, which would
      // also swallow committed files in subdirectories.
      "scripts/*.js",
      // Clubhouse design handoff: prototype JSX from Claude Design, reference only.
      "design/**",
    ],
  },
  {
    // helm/no-raw-error-in-console is scoped to src/ ON PURPOSE.
    //
    // Its whole rationale is Sentry's console integration: it captures
    // console.error at the driver and stringifies every argument, so a plain
    // object becomes the literal "[object Object]" and the incident loses its
    // code, message and details. That integration only runs in the APP
    // runtime. scripts/ is CLI tooling whose console output goes to a
    // terminal or a CI log and never becomes an incident, so the same call
    // there costs nothing and forcing describeError into it would import an
    // `@/` alias that scripts/ tsconfig does not even resolve.
    //
    // Measured: 0 violations under src/, 16 under scripts/. Scoping is the
    // honest fix; adding 16 to a baseline would have recorded debt that is
    // not debt.
    files: ["src/**/*.{ts,tsx}"],
    rules: {
      "helm/no-raw-error-in-console": "error",
    },
  },
  {
    files: ["scripts/**/*.{js,mjs,cjs,ts,mts,cts}"],
    languageOptions: {
      globals: {
        ...globals.node,
      },
    },
  },
  {
    // The GolfHelm Engineering OS's hooks (P2) are plain Node scripts, same
    // shape as scripts/** above. `npm run lint` and CI's "ESLint (e2e, hooks,
    // edge functions)" step reach them since 2026-10-07; without these
    // globals they would report 50 fake `process`/`console` no-undef errors,
    // for the same reason the scripts/wf_*.js block above exists: that is
    // exactly how a directory ends up excluded from linting altogether.
    files: [".claude/hooks/**/*.{js,mjs,cjs}"],
    languageOptions: {
      globals: {
        ...globals.node,
      },
    },
  },
  {
    // Supabase Edge Functions run on Deno, which injects `Deno`. `no-undef` is
    // off for TypeScript so this is inert today; it keeps a .js/.mjs function,
    // or a rule change, from reporting `Deno` as undefined.
    files: ["supabase/functions/**/*.{ts,js,mjs}"],
    languageOptions: {
      globals: {
        Deno: "readonly",
      },
    },
  },
  {
    // Workflow scripts (the Workflow tool's `script` payload, saved to disk).
    // They are executed inside a sandbox that INJECTS these as globals, so they
    // are never imported or declared in the file itself. Without this block
    // eslint reports 62 no-undef errors that are all false — and 62 fake errors
    // is precisely how a directory ends up excluded from linting altogether,
    // which is what had happened to scripts/ before 2026-08-19.
    files: ["scripts/wf_*.js", "scripts/**/*.workflow.js"],
    languageOptions: {
      globals: {
        agent: "readonly",
        parallel: "readonly",
        pipeline: "readonly",
        phase: "readonly",
        log: "readonly",
        args: "readonly",
        budget: "readonly",
        workflow: "readonly",
      },
    },
  },
  // Next.js's own rules (recommended + Core Web Vitals), added 2026-12-09: the
  // repo had none. Three start off because existing code breaks them:
  // no-img-element (30 sites), no-html-link-for-pages (17) and
  // no-before-interactive-script-outside-document (1). Turn each on after its
  // sites are fixed; every other rule is already clean and now guards new code.
  {
    files: ["src/**/*.{ts,tsx,js,jsx}"],
    plugins: { "@next/next": nextPlugin },
    rules: {
      ...nextPlugin.configs.recommended.rules,
      ...nextPlugin.configs["core-web-vitals"].rules,
      "@next/next/no-img-element": "off",
      "@next/next/no-html-link-for-pages": "off",
      "@next/next/no-before-interactive-script-outside-document": "off",
    },
  },
  {
    plugins: {
      "react-hooks": reactHooks,
      "jsx-a11y": jsxA11y,
      // Local plugin namespace for the W0 design-system rules.
      "helm": {
        rules: {
          "no-raw-button": noRawButton,
          "no-raw-input": noRawInput,
          "no-arbitrary-text-px": noArbitraryTextPx,
          "no-banned-color": noBannedColor,
          "no-low-contrast-text": noLowContrastText,
          "no-arbitrary-radius": noArbitraryRadius,
          "no-arbitrary-bg-white": noArbitraryBgWhite,
          "no-unchecked-supabase-error": noUncheckedSupabaseError,
          "no-empty-collection-on-error": noEmptyCollectionOnError,
          "no-healthy-value-on-error": noHealthyValueOnError,
          "no-raw-error-in-console": noRawErrorInConsole,
          "no-unchecked-paginated-read": noUncheckedPaginatedRead,
          "no-unchunked-in-filter": noUnchunkedInFilter,
          "clubhouse-no-raw-value": clubhouseNoRawValue,
          "clubhouse-input-keyboard": clubhouseInputKeyboard,
        },
      },
    },
    rules: {
      "@typescript-eslint/no-unused-vars": ["warn", { "argsIgnorePattern": "^_", "varsIgnorePattern": "^_", "destructuredArrayIgnorePattern": "^_", "caughtErrorsIgnorePattern": "^_" }],
      "@typescript-eslint/no-explicit-any": "warn",
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "warn",

      // TODO(orchestrator): ratchet these to 'error' after Wave 1 sweeps lint-clean — see synthesis §5.
      // jsx-a11y recommended baseline + W0 tightening (synthesis §9), shipped as warnings.
      ...downgradeErrorsToWarn(jsxA11y.configs.recommended.rules),
      "jsx-a11y/no-static-element-interactions": "warn",
      "jsx-a11y/click-events-have-key-events": "warn",

      // W0 canonical design-system rules (synthesis §5), shipped as warnings.
      "helm/no-raw-button": "warn",
      "helm/no-raw-input": "warn",
      "helm/no-arbitrary-text-px": "warn",
      "helm/no-banned-color": "warn",
      "helm/no-arbitrary-radius": "warn",
      "helm/no-arbitrary-bg-white": "warn",

      // 2026-08-07 code-red: a failed Supabase read must not render as an
      // empty one. 15 instances of that were fixed across 12 files in a day.
      //
      // OFF here ON PURPOSE. `npm run lint` runs with --max-warnings 0 and is
      // a hard CI gate, and this rule currently finds 1,111 call sites — so
      // switching it on globally would fail the Lint job on every PR in the
      // repo. That is a decision about how much debt to service, not one to
      // slip in with a bug fix.
      //
      // It runs instead as a RATCHET: `npm run audit:supabase-errors` counts
      // the violations and fails only if the number goes UP
      // (config/baselines/.supabase-error-baseline.json). New code cannot add unchecked reads;
      // the existing 1,111 can be paid down directory by directory, and the
      // baseline lowered as they are. Flip this to "warn" once it reaches 0.
      "helm/no-unchecked-supabase-error": "off",
      // Enforced by scripts/audits/fail-open-audit.mjs, same reason as the rule above:
      // turning it on here would fail Lint on every PR until the debt is paid.
      "helm/no-empty-collection-on-error": "off",
      // Off by default like its siblings: scripts/audits/healthy-on-error-audit.mjs
      // turns it on to take a census, so existing debt does not block every
      // unrelated lint run.
      "helm/no-healthy-value-on-error": "off",
      // Off by default like its siblings: the audit script turns it on to take a
      // census, so existing debt does not block every unrelated lint run.
      "helm/no-unchecked-paginated-read": "off",
      // D8: off here for the same reason as its siblings above —
      // scripts/audits/supabase-chunk-audit.mjs turns it on to take a census so
      // existing debt does not block every unrelated lint run. See
      // .claude/skills/helm-supabase/SKILL.md for the trap this guards.
      "helm/no-unchunked-in-filter": "off",
    },
  },
  // Clubhouse boundary + legacy logger ban for every non-test file outside
  // src/clubhouse. The golf and Clubhouse blocks below set the same rule with
  // their own additions; the overrides at the end of this config carve out the
  // route files and the grandfathered allowlists.
  importRestrictionBase,
  {
    // Census rules (helm/no-healthy-value-on-error and its siblings) are "off"
    // above, so a reasoned `eslint-disable-next-line <rule> -- why` in an
    // ordinary file is reported as an unused directive and fails
    // `npm run lint`. A file that carries such a deliberate exemption is listed
    // here with the rule on: the disable is then used, the audit stops counting
    // the site, and any NEW site in the same file fails lint outright.
    files: ["src/lib/notifications/class-hold.ts"],
    rules: {
      "helm/no-healthy-value-on-error": "warn",
    },
  },
  {
    // CON-09 (owner decision 2026-09-23, "more contrast, more green"): the
    // golf product surfaces were swept clean of the text colours that fail AA
    // on the cream canvas. This keeps them out. Scoped to golf so BaseballHelm
    // and Lift Lab, which still use the legacy scales, are not affected.
    files: [
      "src/components/fairway/**/*.{ts,tsx}",
      "src/components/golf/**/*.{ts,tsx}",
      "src/app/golf/**/*.{ts,tsx}",
    ],
    // Rendered by BaseballHelm's PremiumCalendarClient (golf only imports its
    // types), so it stays on the legacy scales with Baseball (OD-17).
    ignores: ["src/components/golf/calendar/**"],
    rules: {
      "helm/no-low-contrast-text": "error",
    },
  },
  {
    // Clubhouse (src/clubhouse): a fresh UI tree. Fairway UI is off limits,
    // motion goes through the hydration-safe useChReducedMotion(), and haptics
    // go through src/clubhouse/lib/haptics.ts. scripts/clubhouse/check.mjs
    // enforces the design doctrine on top of this.
    files: ["src/clubhouse/**/*.{ts,tsx}"],
    ignores: ["src/clubhouse/lib/haptics.ts", "src/clubhouse/lib/reduced-motion.ts"],
    rules: {
      // Point at the pre-Clubhouse Button and Input; Clubhouse ships its own form styles.
      "helm/no-raw-button": "off",
      "helm/no-raw-input": "off",
      "no-restricted-imports": clubhouseRestrictions,
      // Read the event's value in the handler, before the setter. A state updater can run after React has put the
      // controlled value back (during hydration, or on a deferred render), and then reads the stale box and drops what
      // was typed: the Settings name that never saved on WebKit. `const v = e.target.value; setX((d) => ({ ...d, v }))`.
      "no-restricted-syntax": [
        "error",
        {
          selector:
            "CallExpression:matches([callee.name=/^set[A-Z]/], [callee.property.name=/^set[A-Z]/]):not(:matches([callee.name=/^set(Timeout|Interval|Immediate)$/], [callee.property.name=/^set(Timeout|Interval|Immediate)$/])) > :matches(ArrowFunctionExpression, FunctionExpression) MemberExpression[property.name=/^(target|currentTarget)$/][object.name=/^(e|ev|evt|event)$/]",
          message:
            "Do not read e.target / e.currentTarget inside a state updater: it runs later and can see a stale value. Read the value in the handler first (const value = e.target.value) and use that.",
        },
        {
          // D-70 (Clubhouse A+ A14): navigation is silent, as on iOS. A Link, or a row component that takes an href (a
          // LedgerRow, a Button drawn as a link), may tick 'press' or 'commit' (a primary action), never 'select'.
          selector: "JSXOpeningElement:has(> JSXAttribute[name.name='href']) > JSXAttribute CallExpression[callee.name='haptic'][arguments.0.value='select']",
          message: "A navigation link is silent (D-70): drop haptic('select') from this element, which takes an href. A primary action may use haptic('press').",
        },
        {
          // The same for a handler that navigates by hand: haptic('select') and router.push in one block.
          selector:
            // One level under :has (esquery 1.7 misreads `:has(> A > B)`), so each statement is matched by its expression's fields.
            "BlockStatement:has(> ExpressionStatement[expression.callee.name='haptic'][expression.arguments.0.value='select']):has(> ExpressionStatement[expression.callee.property.name='push']:matches([expression.callee.object.name='router'], [expression.callee.object.property.name='router']))",
          message: "Navigation is silent (D-70): drop haptic('select') before router.push. A primary action may use haptic('press').",
        },
      ],
    },
  },
  {
    // Clubhouse paints and sizes through --ch-* tokens (design lab GAP-S2, dsx-09): colour and size literals in a
    // style, an SVG paint attribute or a Tailwind arbitrary class are counted per file against
    // config/clubhouse/tsx-raw-values.json, and the counts may only fall (npm run clubhouse:raw-values -- --update).
    files: ["src/clubhouse/**/*.{ts,tsx}"],
    ignores: ["src/clubhouse/**/__tests__/**", "src/clubhouse/**/*.test.{ts,tsx}", "src/clubhouse/preview/**"],
    rules: {
      "helm/clubhouse-no-raw-value": "error",
    },
  },
  {
    // Inputs the keyboard understands (UI constitution Article VII, Article II 1.3.5; input-keyboards, 2026-12-03): a
    // Clubhouse text field is ui/Input or ui/Textarea, whose required `kind` sets the keyboard, autocomplete, capitals,
    // corrections and the return key. A raw field left over must carry inputMode (or a semantic type) and
    // enterKeyHint, and a field named like a number opens the digit pad. autocomplete-valid reads the wrappers too.
    files: ["src/clubhouse/**/*.tsx"],
    ignores: ["src/clubhouse/**/__tests__/**", "src/clubhouse/**/*.test.tsx", "src/clubhouse/ui/Input.tsx"],
    rules: {
      "helm/clubhouse-input-keyboard": "error",
      "jsx-a11y/autocomplete-valid": ["error", { inputComponents: clubhouseFieldComponents }],
      // A <label> wrapping ui/Input labels it, as it did the raw field (same severity as the recommended set above).
      "jsx-a11y/label-has-associated-control": ["warn", { controlComponents: ["Input", "Textarea"] }],
    },
  },
  {
    // MOT-RM / haptics (2026-09 golf audit): golf surfaces go through the
    // hydration-safe motion guard and the semantic haptic vocabulary. Raw
    // framer-motion useReducedMotion() returns null before hydration (#418
    // class), and raw triggerHaptic() bypasses the golf haptic mapping and the
    // user's haptics preference. src/components/golf/calendar is shared with
    // BaseballHelm and keeps its legacy calls; the dev haptics lab calls the
    // raw bridge on purpose.
    files: [
      "src/components/fairway/**/*.{ts,tsx}",
      "src/components/golf/**/*.{ts,tsx}",
      "src/app/golf/**/*.{ts,tsx}",
      // The round engine left src/app/golf for src/lib/golf (ROUNDS_PLAN step 4b); its bans came with it.
      "src/lib/golf/round-session/**/*.{ts,tsx}",
    ],
    ignores: [
      "src/components/golf/calendar/**",
      "src/app/golf/(dashboard)/dashboard/dev/haptics/**",
      "**/*.test.{ts,tsx}",
      "**/__tests__/**",
    ],
    rules: {
      "no-restricted-imports": golfRestrictions,
    },
  },
  {
    // Public marketing surfaces (landing, products, pricing, about, legal) run
    // on their OWN token system — the Helm linen module (helm-landing.module.css)
    // with raw <button>/<input> and a bespoke editorial type scale. The W0
    // design-system rules govern the Fairway DASHBOARD primitives, not these
    // pages, so the raw-element / arbitrary-text-px checks are off here.
    files: [
      "src/app/page.tsx",
      "src/app/about/**/*.{ts,tsx}",
      "src/app/products/**/*.{ts,tsx}",
      "src/app/pricing/**/*.{ts,tsx}",
      "src/app/(legal)/**/*.{ts,tsx}",
      "src/components/landing/**/*.{ts,tsx}",
      "src/components/products/**/*.{ts,tsx}",
    ],
    rules: {
      "helm/no-raw-button": "off",
      "helm/no-raw-input": "off",
      "helm/no-arbitrary-text-px": "off",
    },
  },
  // MUST stay last: route-file and allowlist carve-outs replace the options set above.
  ...importRestrictionOverrides()
);
