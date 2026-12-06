import { ScreenView } from "@/components/ScreenView";
import { ScanReview } from "@/features/Scans/ScanReview/ScanReview";
import { useRouteParams } from "@/navigation/types";

export const ReviewScreen = () => {
    const { id } = useRouteParams<"Review">();

    return (
        <ScreenView>
            <ScanReview id={id} />
        </ScreenView>
    );
};
