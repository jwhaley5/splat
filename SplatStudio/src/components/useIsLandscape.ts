import { useMemo, useSyncExternalStore } from "react";
import { useRootContext } from "nitro-ui-renderer";

/** Whether the screen is wider than tall, updating as the phone turns. */
export const useIsLandscape = (): boolean => {
    const controller = useRootContext();
    const store = useMemo(
        () => ({
            getSnapshot: () => {
                const frame = controller.view.getFrame();
                return frame.width > frame.height;
            },
            subscribe: (onChange: () => void) =>
                controller.addOnSizeChangedListener(onChange).remove,
        }),
        [controller],
    );
    return useSyncExternalStore(store.subscribe, store.getSnapshot);
};
