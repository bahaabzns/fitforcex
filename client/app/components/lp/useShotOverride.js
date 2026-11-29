import { useLocale } from "next-intl";
import { useLandingContent } from "@/app/contexts/landing";

/**
 * An academy's own screenshot of a screen, in the visitor's language: { src, small } or null (use FitForce's).
 * For sections that lay their pictures out themselves (the hero dashboard, the "Bring your own content" dialogs).
 */
export default function useShotOverride(shotId) {
    const { shots } = useLandingContent();
    const locale = useLocale();
    return shots[shotId]?.[locale] ?? null;
}
