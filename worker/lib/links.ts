import { signToken } from "./tokens";

/** The three private links for a card, as paths. The page adds its own address in front. */
export async function cardLinks(secret: string, cardId: string, riderVersion: number) {
  const [v, c, r] = await Promise.all([
    signToken(secret, cardId, "v"),
    signToken(secret, cardId, "c"),
    signToken(secret, cardId, "r", riderVersion),
  ]);
  return { vendor: `/v/#${v}`, customer: `/c/#${c}`, rider: `/r/#${r}` };
}
