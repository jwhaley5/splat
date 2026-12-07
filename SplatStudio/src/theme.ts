// Black everywhere, like a chat app's dark mode: neutral greys carry the layout, and colour is kept for what
// should pop (the glowing blue primary action, the mint accent, status and errors).
export const palette = {
    black: "#000000",
    gray950: "#0E0E10",
    gray900: "#161618",
    gray800: "#212124",
    gray700: "#2E2E32",
    blue600: "#2F4BE0",
    blue500: "#3A5BFF",
    blue400: "#6A84FF",
    mint500: "#2FCBB2",
    mint400: "#5FE8D0",
    mint100: "#D9FFF6",
    white: "#F5F5F7",
    gray300: "#B4B4BC",
    gray400: "#8B8B93",
    coral400: "#FF6B8A",
    coral200: "#FFB3C2",
} as const;

const colors = {
    background: palette.black,
    surface: palette.gray900,
    surfaceRaised: palette.gray800,
    border: "#FFFFFF14",
    borderStrong: "#FFFFFF26",

    primary: palette.blue500,
    primaryPressed: palette.blue600,
    onPrimary: "#FFFFFF",
    accent: palette.mint400,
    onAccent: palette.black,
    glow: palette.mint100,

    text: palette.white,
    textMuted: palette.gray300,
    textSubtle: palette.gray400,

    danger: palette.coral400,
    dangerText: palette.coral200,
    onDanger: palette.black,
    overlay: "#0E0E10CC",
    overlayBorder: "#FFFFFF24",
    viewfinder: "#F5F5F7E6",
} as const;

export const theme = {
    colors,
    gradients: {
        brand: {
            type: "linear-gradient" as const,
            colors: [palette.blue500, palette.mint400],
            start: { x: 0, y: 0 },
            end: { x: 1, y: 1 },
        },
        primary: {
            type: "linear-gradient" as const,
            colors: [palette.blue400, palette.blue500],
        },
    },
    radii: { sm: 10, md: 16, lg: 24, pill: 999 },
    shadows: {
        glow: [{ offsetX: 0, offsetY: 6, blurRadius: 20, color: "#3A5BFF66" }],
        card: [{ offsetX: 0, offsetY: 4, blurRadius: 14, color: "#00000040" }],
    },
};

export type Theme = typeof theme;
