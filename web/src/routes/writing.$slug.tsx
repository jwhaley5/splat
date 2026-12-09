import { createFileRoute, notFound } from "@tanstack/react-router";
import { isPostSlug } from "../routeParams";
import { PostLayout } from "../writing/PostLayout";
import { postBySlug } from "../writing/posts";

export const Route = createFileRoute("/writing/$slug")({
    beforeLoad: ({ params }) => {
        if (!isPostSlug(params.slug)) {
            throw notFound();
        }
    },
    component: PostPage,
});

/** A post by its address, or a short note when there is no such post. Posts are public, like /design. */
function PostPage() {
    const { slug } = Route.useParams();
    const post = postBySlug(slug);
    return post ? (
        <PostLayout post={post} />
    ) : (
        <div role="alert" className="alert alert-soft mx-auto max-w-3xl">
            <span>There is no post at this address.</span>
        </div>
    );
}
