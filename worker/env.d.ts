// Secrets are not in wrangler.jsonc, so `wrangler types` does not know them on a fresh clone.
// Set with `yarn wrangler secret put TOKEN_SECRET -c worker/wrangler.jsonc`; locally in worker/.dev.vars.
interface Env {
  TOKEN_SECRET: string;
}
