export const palette = {
    navy950: "#070D26",
    navy900: "#0B1437",
    navy800: "#111C4A",
    navy700: "#1A2A66",
    navy600: "#2A3C84",
    blue600: "#2F4BE0",
    blue500: "#3A5BFF",
    blue400: "#6A84FF",
    mint500: "#2FCBB2",
    mint400: "#5FE8D0",
    mint100: "#D9FFF6",
    ice: "#F2F6FF",
    slate300: "#B4BEDD",
    slate400: "#8A96BE",
    coral400: "#FF6B8A",
    coral200: "#FFB3C2",
} as const;

const colors = {
    background: palette.navy900,
    surface: palette.navy800,
    surfaceRaised: palette.navy700,
    border: "#2A3C8466",
    borderStrong: palette.navy600,

    primary: palette.blue500,
    primaryPressed: palette.blue600,
    onPrimary: "#FFFFFF",
    accent: palette.mint400,
    onAccent: palette.navy900,
    glow: palette.mint100,

    text: palette.ice,
    textMuted: palette.slate300,
    textSubtle: palette.slate400,

    danger: palette.coral400,
    dangerText: palette.coral200,
    onDanger: palette.navy900,
    overlay: "#0B1437CC",
    overlayBorder: "#F2F6FF26",
    viewfinder: "#F2F6FFE6",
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
        background: {
            type: "linear-gradient" as const,
            colors: [palette.navy800, palette.navy900, palette.navy950],
            locations: [0, 0.45, 1],
        },
    },
    radii: { sm: 10, md: 16, lg: 24, pill: 999 },
    shadows: {
        glow: [{ offsetX: 0, offsetY: 6, blurRadius: 20, color: "#3A5BFF66" }],
        card: [{ offsetX: 0, offsetY: 4, blurRadius: 14, color: "#00000040" }],
    },
};

export type Theme = typeof theme;
