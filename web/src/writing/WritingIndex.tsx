import { navigate } from "../route";
import { PostMeta } from "./PostLayout";
import { postPath, POSTS } from "./posts";

/** /writing: the engineering write-ups, newest first. */
export const WritingIndex = () => (
    <div className="mx-auto max-w-3xl space-y-6">
        <header className="space-y-1">
            <h1 className="text-3xl font-bold">Writing</h1>
            <p className="text-base-content/70">How the parts of Splat Studio work, written as they were built, with the real code and the numbers real scans produced.</p>
        </header>
        <ul className="space-y-3">
            {POSTS.map((post) => (
                <li key={post.slug}>
                    <a
                        href={postPath(post.slug)}
                        className="card card-border bg-base-200 hover:border-primary block overflow-hidden transition-colors"
                        onClick={(event) => {
                            if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) {
                                return;
                            }
                            event.preventDefault();
                            navigate(postPath(post.slug));
                        }}
                    >
                        {post.Cover && (
                            <div className="aspect-[21/9]">
                                <post.Cover />
                            </div>
                        )}
                        <div className="p-5">
                            <h2 className="text-xl font-semibold">{post.title}</h2>
                            <p className="text-base-content/70 mt-1 text-sm">{post.summary}</p>
                            <div className="mt-3">
                                <PostMeta post={post} />
                            </div>
                        </div>
                    </a>
                </li>
            ))}
        </ul>
    </div>
);
