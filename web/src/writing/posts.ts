import { UmeyamaCover } from "./posts/UmeyamaFigures";
import { UmeyamaPost } from "./posts/UmeyamaPost";

// Splat Studio's engineering write-ups: how a part of the pipeline works, built from the code it runs and the numbers
// real scans produced. Newest first. Adding a post: a component in posts/ and an entry here.

export type Post = {
    slug: string;
    title: string;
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

export const POSTS: Post[] = [
    {
        slug: "umeyama",
        title: "Putting a scan into real metres",
        summary: "COLMAP knows the shape of the room but not its size or which way is up. Lining its camera path up with ARKit's fixes both; here is the fit that does it, step by step.",
        date: "2026-12-07",
        minutes: 12,
        tags: ["alignment", "ARKit", "COLMAP", "linear algebra"],
        Body: UmeyamaPost,
        Cover: UmeyamaCover,
    },
];

export const postBySlug = (slug: string) => POSTS.find((post) => post.slug === slug);

export const postPath = (slug: string) => `/writing/${slug}`;
