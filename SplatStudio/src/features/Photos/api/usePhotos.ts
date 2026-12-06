import { useAsync } from "@/api/useAsync";
import { usePhotoCamera } from "@/cameras";
import type { PhotoRow } from "../types";
import { syncPhotoLibrary } from "./syncPhotoLibrary";

export const usePhotos = () => {
    const camera = usePhotoCamera();
    return useAsync<PhotoRow[]>(async () => {
        const files = camera.listPhotos();
        try {
            return await syncPhotoLibrary(files);
        } catch {
            return files.map((filename) => ({
                filename,
                file_created_at: null,
                indexed_at: "",
            }));
        }
    }, [camera]);
};
