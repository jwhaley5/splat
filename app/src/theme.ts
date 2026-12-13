import { tokens } from "./theme.tokens";

// The shared Splat Studio scheme (Ember: warm charcoal, amber for the one main action, teal accent), generated
// from design/tokens.json so the phone and the web client match. Screens use these semantic names; change a
// value in the tokens, not here.
const t = tokens.colors;
const d = tokens.derived;

const colors = {
    background: t["base-100"],
    surface: t["base-200"],
    surfaceRaised: t["base-300"],
    border: d.border,
    borderStrong: d.borderStrong,

    primary: t.primary,
    primaryPressed: d.primaryPressed,
    onPrimary: t["primary-content"],
    accent: t.accent,
    onAccent: t["accent-content"],
    glow: d.primaryLight,

    text: t["base-content"],
    textMuted: d.textMuted,
    textSubtle: d.textSubtle,

    success: t.success,
    info: t.info,
    warning: t.warning,
    danger: t.error,
    dangerText: d.errorLight,
    onDanger: t["error-content"],
    overlay: d.overlay,
    overlayBorder: d.overlayBorder,
    viewfinder: d.viewfinder,
} as const;

export const theme = {
    colors,
    /** Translucent fills behind status chips, matching the web client's badges. */
    fills: { success: d.successFill, info: d.infoFill, danger: d.errorFill, neutral: d.neutralFill },
    gradients: {
        brand: {
            type: "linear-gradient" as const,
            colors: [t.primary, t.accent],
            start: { x: 0, y: 0 },
            end: { x: 1, y: 1 },
        },
        primary: {
            type: "linear-gradient" as const,
            colors: [d.primaryLight, t.primary],
        },
    },
    radii: { sm: tokens.radii.field - 2, md: tokens.radii.box, lg: tokens.radii.boxLarge, pill: tokens.radii.selector },
    shadows: {
        glow: [{ offsetX: 0, offsetY: 6, blurRadius: 20, color: d.primaryGlow }],
        card: [{ offsetX: 0, offsetY: 4, blurRadius: 14, color: "#00000040" }],
    },
};

export type Theme = typeof theme;
