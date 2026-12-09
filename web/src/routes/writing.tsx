import { createFileRoute } from "@tanstack/react-router";

// The writing section's parent: the index and the posts share this path. With no component it renders its
// child, and the route generator needs the file to give the two pages a parent.
export const Route = createFileRoute("/writing")({});
