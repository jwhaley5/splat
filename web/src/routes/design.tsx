import { createFileRoute } from "@tanstack/react-router";
import { DesignSystem } from "../design/DesignSystem";

export const Route = createFileRoute("/design")({
    component: DesignSystem,
});
