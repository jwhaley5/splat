import { useEffect, useState } from "react";
import { Image, View } from "nitro-ui-renderer";
import { ImageLoader } from "nitro-ui-renderer/hybrids";
import { BrandMark } from "@/components/Brand";

/** Downloaded thumbnails by scan and cloud version, shared by every card, so scrolling never fetches one twice. */
const bytes = new Map<string, Promise<ArrayBuffer>>();

const fetchThumbnail = (key: string, url: string): Promise<ArrayBuffer> => {
    let pending = bytes.get(key);
    if (!pending) {
        pending = fetch(url).then(async (response) => {
            if (!response.ok) {
                throw new Error(`Thumbnail request failed: ${response.status}`);
            }
            const data = await response.arrayBuffer();
            // TEMPORARY diagnostic for "Error -17102 decompressing image": what actually arrives. A JPEG starts ff d8.
            const head = Array.from(new Uint8Array(data.slice(0, 4)))
                .map((byte) => byte.toString(16).padStart(2, "0"))
                .join(" ");
            console.log(
                `[thumb] ${key} status ${response.status} type ${response.headers.get("content-type")} bytes ${data.byteLength} head ${head}`,
            );
            return data;
        });
        // A failed download (an expired link, no network) is tried again on the next list refresh.
        pending.catch(() => bytes.delete(key));
        bytes.set(key, pending);
    }
    return pending;
};

/**
 * A picture from a short-lived link, downloaded once per `key` and shared across the app; undefined until it is ready
 * or when there is none. `key` names the picture and its version, since the link itself changes on every refresh.
 */
export const useRemoteImage = (
    key: string,
    url: string | null | undefined,
): ImageLoader | undefined => {
    const [loaded, setLoaded] = useState<{
        key: string;
        loader: ImageLoader;
    }>();
    useEffect(() => {
        if (!url) {
            return;
        }
        let current = true;
        fetchThumbnail(key, url).then(
            (data) => {
                if (current) {
                    setLoaded({
                        key,
                        loader: new ImageLoader(async () => data),
                    });
                }
            },
            () => undefined,
        );
        return () => {
            current = false;
        };
    }, [key, url]);
    return loaded?.key === key ? loaded.loader : undefined;
};

/**
 * A still picture of the scan's splat, rendered by the cloud job, with the logo shown until it arrives and kept
 * when there is no picture. A plain image: no GPU work in the list.
 */
export const ScanThumbnail = ({
    id,
    url,
    version,
    dimmed,
    width,
    height,
}: {
    id: string;
    url: string | null | undefined;
    version: string | null | undefined;
    dimmed: boolean;
    width: number;
    height: number;
}) => {
    const picture = useRemoteImage(`${id}:${version ?? ""}`, url);
    return (
        <View
            style={{ opacity: dimmed ? 0.4 : 1 }}
            layout={{
                width,
                height,
                overflow: "hidden",
                alignItems: "center",
                justifyContent: "center",
            }}
        >
            {picture ? (
                <Image
                    image={picture}
                    resizeMode="cover"
                    isUserInteractionEnabled={false}
                    layout={{ width, height }}
                />
            ) : (
                <BrandMark size={30} />
            )}
        </View>
    );
};
