// The input rules and their library are not needed to show the seller's pass, only when something is saved, so they
// are downloaded apart from the page (DECISIONS 059). The page asks for them once the pass is on screen, so they are
// normally there before the first tap. `null` means they could not be downloaded: nothing was sent.
export const loadSchemas = () => import("@/shared/schemas").catch(() => null);
