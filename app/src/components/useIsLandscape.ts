import { useMemo, useSyncExternalStore } from "react";
import { useRootContext } from "nitro-ui-renderer";

type ScreenSize = { width: number; height: number };

/** The root view's size in points, updating as the phone turns. */
export const useScreenSize = (): ScreenSize => {
    const controller = useRootContext();
    const store = useMemo(() => {
        let snapshot: ScreenSize = { width: 0, height: 0 };
        return {
            getSnapshot: () => {
                const { width, height } = controller.view.getFrame();
                // Keep the same object while the size is unchanged, as useSyncExternalStore requires.
                if (width !== snapshot.width || height !== snapshot.height) {
                    snapshot = { width, height };
                }
                return snapshot;
            },
            subscribe: (onChange: () => void) =>
                controller.addOnSizeChangedListener(onChange).remove,
        };
    }, [controller]);
    return useSyncExternalStore(store.subscribe, store.getSnapshot);
};

/** Whether the screen is wider than tall, updating as the phone turns. */
export const useIsLandscape = (): boolean => {
    const { width, height } = useScreenSize();
    return width > height;
};
