import { createFileRoute } from "@tanstack/react-router";
import { WritingIndex } from "../writing/WritingIndex";

export const Route = createFileRoute("/writing/")({
    component: WritingIndex,
});
