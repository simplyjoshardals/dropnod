# DropNod

Delivery passes for vendors, customers and riders. Plans are in `docs/`; start with `docs/BUILD_PLAN.md`.

## Run

```bash
yarn install
yarn db:migrate:local   # once, and after new migrations
yarn dev:api    # terminal 1: API on port 8787
yarn dev        # terminal 2: site on port 3000
yarn build      # static site in out/
yarn typecheck
yarn lint
yarn test
```

## Checks before a release

```bash
yarn e2e                                        # one delivery from start to finish, on your computer
yarn e2e https://dropnod.pages.dev              # the same on the live site
yarn check:security https://dropnod.pages.dev   # the security cases in docs/DATA_MODEL.md section 7
```

`yarn e2e` uses the Chrome installed on your computer. Add `--headed` to watch it.
`yarn check:security` makes its own test passes and deletes them. It leaves one expired on purpose, for the hourly
cleanup, and changes that one row with wrangler, so wrangler must be signed in. Run `yarn wrangler tail -c worker/wrangler.jsonc`
in a second window at the same time and check that the words it lists at the end never appear there.
Both runs add to the live counts (passes created, customer opened and answered, delivered).

## Deploy

```bash
yarn wrangler secret list -c worker/wrangler.jsonc   # TOKEN_SECRET must be listed (the value is never shown)
yarn db:migrate:remote
yarn deploy:api     # always first
yarn deploy:site
```
