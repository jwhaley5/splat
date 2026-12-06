import { useAsync } from "@/api/useAsync";
import { useCamera } from "@/cameras";
import type { PhotoRow } from "../types";
import { syncPhotoLibrary } from "./syncPhotoLibrary";

export const usePhotos = () => {
    const camera = useCamera();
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
