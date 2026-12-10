// Theme tokens of the app (ADR-032 (4), ADR-043 (2)). The look starts from the Neutral theme of the design system;
// an entry here overrides one of its tokens, with one value for both modes or a [light, dark] pair, for example
//   "--color-accent": ["#0b5fff", "#8ab4ff"],
// Only non-secret display values (colors, sizes, radii, font stacks) belong here. Names are the theme's own token
// names (checked by the type below); internal variables that start with "--_" are never overridden.
// No app code reads these values: changing them changes the look only, not the behaviour.
// Text keeps a WCAG contrast of at least 4.5:1 in light and dark (scripts/check-theme-contrast.ts).
//
// Source: packages/design-tokens of KataStudio (MIT). The generated app has a copy at apps/web/src/ui/design-tokens.ts.
import type { TokenName, TokenValue } from "@astryxdesign/core/theme";

/** Token overrides keyed by the theme's token name: one value for both modes, or [light, dark]. */
export type ThemeTokens = Readonly<Partial<Record<TokenName, TokenValue>>>;

/** The name of the app's theme when it overrides tokens (the value of the data-astryx-theme attribute). */
export const themeName = "app";

/** The app's overrides. Empty: the app uses the Neutral theme as it is. */
export const tokens: ThemeTokens = {};
