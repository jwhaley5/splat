import { type ReactNode, useCallback } from "react";
import { View, type ViewProps } from "nitro-ui-renderer";
import type { View as NativeView } from "nitro-ui-renderer/hybrids";

/**
 * Rises a little and fades in when it first appears, after `delay` seconds. Give it a new `key` to play it again.
 * Stagger the delays of neighbours so a screen settles in piece by piece.
 */
export const FadeIn = ({
    delay = 0,
    rise = 14,
    layout,
    children,
}: {
    delay?: number;
    rise?: number;
    layout?: ViewProps["layout"];
    children: ReactNode;
}) => {
    // Stable, so a re-render does not play it again: it runs once, when the view first mounts.
    const appear = useCallback((view: NativeView | null) => {
        if (!view) {
            return;
        }
        view.opacity = 0;
        view.setTranslation(0, rise, 0);
        view.animateSpring(0.7, 0.85, () => {
            view.opacity = 1;
            view.setTranslation(0, 0, 0);
        }).startAnimation(delay);
        // No dependencies on purpose: the first delay and rise are the ones that count.
    }, []);

    return (
        <View layout={layout} ref={appear}>
            {children}
        </View>
    );
};
