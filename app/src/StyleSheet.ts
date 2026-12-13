import type { ViewProps } from "nitro-ui-renderer";

type Entry = { style?: ViewProps["style"]; layout?: ViewProps["layout"] };

export const StyleSheet = {
    create: <T extends Record<string, Entry>>(styles: T): T => styles,
};
