import { HillClimbCover } from "./posts/HillClimbFigures";
import { HillClimbPost } from "./posts/HillClimbPost";
import { SplatViewerCover } from "./posts/SplatViewerFigures";
import { SplatViewerPost } from "./posts/SplatViewerPost";
import { UmeyamaCover } from "./posts/UmeyamaFigures";
import { UmeyamaPost } from "./posts/UmeyamaPost";
import { POST_SLUG, type PostSlug } from "./slugs";

// Splat Studio's engineering write-ups: how a part of the pipeline works, built from the code it runs and the numbers
// real scans produced. Newest first. Adding a post: a component in posts/, a slug in slugs.ts, and an entry here.

export type Post = {
    slug: PostSlug;
    title: string;
    /** Who wrote it, shown with the date on the index and the post. */
    author: string;
    /** One line for the index. */
    summary: string;
    /** ISO date it was written. */
    date: string;
    minutes: number;
    tags: string[];
    Body: () => React.ReactNode;
    /** A rendered cover for the post and its card: drawn from real data, never a picture of someone's home unless approved. */
    Cover?: () => React.ReactNode;
};

const AUTHOR = "John Whaley";

export const POSTS: Post[] = [
    {
        slug: POST_SLUG.hillClimb,
        title: "Hill climbing the training settings",
        author: AUTHOR,
        summary: "A search over 16 training settings on one room found 3 dB on short runs and a smaller file at full length. Checking the method found noise eight times its margin and two settings that do nothing; looking at the result exposed a 21° tilt.",
        date: "2026-12-21",
        minutes: 13,
        tags: ["training", "search", "gsplat", "alignment"],
        Body: HillClimbPost,
        Cover: HillClimbCover,
    },
    {
        slug: POST_SLUG.splatViewer,
        title: "How a phone draws half a million Gaussians",
        author: AUTHOR,
        summary: "From the 59 numbers training stores per Gaussian to blended pixels: decoding, projecting each ellipsoid to a screen ellipse, shading it, and sorting 515,394 of them by depth without stalling a frame.",
        date: "2026-12-08",
        minutes: 12,
        tags: ["rendering", "Metal", "Gaussian splatting", "sorting"],
        Body: SplatViewerPost,
        Cover: SplatViewerCover,
    },
    {
        slug: POST_SLUG.umeyama,
        title: "Putting a scan into real metres",
        author: AUTHOR,
        summary: "COLMAP knows the shape of the room but not its size or which way is up. Lining its camera path up with ARKit's fixes both; here is the fit that does it, step by step.",
        date: "2026-12-07",
        minutes: 12,
        tags: ["alignment", "ARKit", "COLMAP", "linear algebra"],
        Body: UmeyamaPost,
        Cover: UmeyamaCover,
    },
];

export const postBySlug = (slug: string) => POSTS.find((post) => post.slug === slug);

export const postPath = (slug: PostSlug) => `/writing/${slug}`;
