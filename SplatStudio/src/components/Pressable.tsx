import { useState } from "react";
import { TapGestureRecognizer, View, type ViewProps } from "nitro-ui-renderer";

const noGestures: TapGestureRecognizer[] = [];

export const Pressable = ({
    onPress,
    disabled = false,
    children,
    ...props
}: ViewProps & { onPress: () => void; disabled?: boolean }) => {
    const [gestures] = useState(() => [new TapGestureRecognizer()]);
    gestures[0].onTap = onPress;

    return (
        <View {...props} gestureRecognizers={disabled ? noGestures : gestures}>
            {children}
        </View>
    );
};
