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

## Deploy

```bash
yarn db:migrate:remote
yarn deploy:api     # always first
yarn deploy:site
```
