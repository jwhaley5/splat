import type { ReactNode } from "react";
import { ScrollView, ScrollViewContent, View } from "nitro-ui-renderer";
import { KeyboardInset } from "app-ui";

/**
 * The one layout for screens that can overflow: an optional fixed header, a scrolling body, and an
 * optional footer pinned below it. The footer rides on top of the keyboard, the body gains the covered
 * height as inset so UIKit can scroll a focused field into view, dragging the body closes the keyboard,
 * and Return closes it from single-line fields. Sits inside `ScreenView`, which pads the safe area.
 */
export const ScrollPage = ({
    header,
    footer,
    children,
    paddingHorizontal = 20,
    paddingTop = 16,
    paddingBottom = 24,
}: {
    header?: ReactNode;
    footer?: ReactNode;
    children: ReactNode;
    paddingHorizontal?: number;
    paddingTop?: number;
    paddingBottom?: number;
}) => (
    <KeyboardInset layout={{ flex: 1 }}>
        {header !== undefined && <View>{header}</View>}
        <ScrollView contentInsetAdjustmentBehavior="never" layout={{ flex: 1 }}>
            <ScrollViewContent
                layout={{ paddingHorizontal, paddingTop, paddingBottom }}
            >
                {children}
            </ScrollViewContent>
        </ScrollView>
        {/* KeyboardInset rides its last child on the keyboard; an empty one leaves only the inset. */}
        {footer !== undefined ? (
            <View
                layout={{
                    paddingHorizontal,
                    paddingTop: 12,
                    paddingBottom: 12,
                }}
            >
                {footer}
            </View>
        ) : (
            <View layout={{ height: 0 }} />
        )}
    </KeyboardInset>
);
