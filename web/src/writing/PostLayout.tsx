import { navigate } from "../route";
import type { Post } from "./posts";

const longDate = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });

export const PostMeta = ({ post }: { post: Post }) => (
    <div className="text-base-content/60 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        <time dateTime={post.date}>{longDate(post.date)}</time>
        <span>{post.minutes} min read</span>
        <span className="flex flex-wrap gap-1">
            {post.tags.map((tag) => (
                <span key={tag} className="badge badge-sm border-transparent bg-base-content/10 text-base-content/70">
                    {tag}
                </span>
            ))}
        </span>
    </div>
);

/** A post's page: back to the index, title, date and tags, then the post. */
export const PostLayout = ({ post }: { post: Post }) => (
    <article className="mx-auto max-w-6xl space-y-4">
        <a
            href="/writing"
            className="btn btn-ghost btn-sm -ml-2"
            onClick={(event) => {
                event.preventDefault();
                navigate("/writing");
            }}
        >
            ← Writing
        </a>
        {post.Cover && (
            <div className="rounded-box border-base-300 aspect-[21/9] overflow-hidden border">
                <post.Cover />
            </div>
        )}
        <header className="space-y-2">
            <h1 className="text-3xl font-bold">{post.title}</h1>
            <PostMeta post={post} />
        </header>
        <post.Body />
    </article>
);
