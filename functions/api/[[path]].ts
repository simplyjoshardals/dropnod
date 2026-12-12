// Forwards every /api/* request to the private Worker, unchanged.
export const onRequest: PagesFunction<{ API: Fetcher }> = ({ request, env }) =>
  env.API.fetch(request);
