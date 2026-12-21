// Every post's address, in one place so a link to a post is checked by the compiler. Kept apart from posts.ts,
// which imports the post components, so a post can link to another without an import cycle.

export const POST_SLUG = {
    hillClimb: "hill-climb",
    splatViewer: "splat-viewer",
    umeyama: "umeyama",
} as const;

export type PostSlug = (typeof POST_SLUG)[keyof typeof POST_SLUG];
