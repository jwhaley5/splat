import { View } from "nitro-ui-renderer";
import { StyleSheet } from "@/StyleSheet";
import { theme } from "@/theme";

const LENGTH = 36;
const THICKNESS = 5;
const INSET = 20;

type Corner = "tl" | "tr" | "bl" | "br";

export const ViewfinderCorners = ({ active = false }: { active?: boolean }) => {
    return (
        <View
            isUserInteractionEnabled={false}
            style={{ opacity: active ? 1 : 0.75 }}
            {...styles.overlay}
        >
            <Bracket corner="tl" />
            <Bracket corner="tr" />
            <Bracket corner="bl" />
            <Bracket corner="br" />
        </View>
    );
};

const Bracket = ({ corner }: { corner: Corner }) => {
    const vertical = corner[0] === "t" ? { top: INSET } : { bottom: INSET };
    const horizontal = corner[1] === "l" ? { left: INSET } : { right: INSET };

    return (
        <>
            <View
                {...styles.bar}
                layout={{
                    position: "absolute",
                    ...vertical,
                    ...horizontal,
                    width: LENGTH,
                    height: THICKNESS,
                }}
            />
            <View
                {...styles.bar}
                layout={{
                    position: "absolute",
                    ...vertical,
                    ...horizontal,
                    width: THICKNESS,
                    height: LENGTH,
                }}
            />
        </>
    );
};

const styles = StyleSheet.create({
    overlay: {
        layout: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 },
    },
    bar: {
        style: {
            background: theme.colors.viewfinder,
            cornerRadius: THICKNESS / 2,
        },
    },
});
