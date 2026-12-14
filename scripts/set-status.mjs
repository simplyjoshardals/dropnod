// Sets the newest card in your LOCAL database to a status, so you can look at each screen before the
// buttons that change status exist. Usage: yarn try:status CONFIRMED
//   statuses: AWAITING_BUYER, CONFIRMED, RESCHEDULE_REQUESTED, DELIVERED, CANCELLED
// Extra switches (combine them with a status):
//   --place      fill in a landmark, gate code and instruction
//   --passed     move the delivery window into the past (to see "That time has passed")
//   --future     put the window back to about a day ahead
//   --note-only  with RESCHEDULE_REQUESTED: the customer wrote a note but asked for no new time
// Only ever touches the local database.
import { spawnSync } from "node:child_process";

const status = (process.argv[2] ?? "").toUpperCase();
const flag = (name) => process.argv.includes(name);
const place = flag("--place");
const valid = ["AWAITING_BUYER", "CONFIRMED", "RESCHEDULE_REQUESTED", "DELIVERED", "CANCELLED"];
if (!valid.includes(status)) {
  console.log(`Usage: yarn try:status <${valid.join(" | ")}> [--place] [--passed | --future] [--note-only]`);
  process.exit(1);
}

// Every status starts from a clean slate, so moving between them never trips a database rule.
const sets = [
  `status='${status}'`,
  "delivered_at=" + (status === "DELIVERED" ? "unixepoch()" : "NULL"),
  "delivered_via=" + (status === "DELIVERED" ? "'PIN'" : "NULL"),
  "no_pin_reason=NULL",
  "reschedule_start=" + (status === "RESCHEDULE_REQUESTED" && !flag("--note-only") ? "window_start + 7200" : "NULL"),
  "reschedule_note=" + (status === "RESCHEDULE_REQUESTED" ? "'Please can it be later? I will be at work.'" : "NULL"),
];
if (flag("--passed")) sets.push("window_start=unixepoch()-14400", "window_end=unixepoch()-7200", "expires_at=unixepoch()+86400");
if (flag("--future")) sets.push("window_start=(unixepoch()/3600+26)*3600", "window_end=(unixepoch()/3600+26)*3600+7200");
if (flag("--passed") && flag("--future")) {
  console.log("Choose --passed or --future, not both.");
  process.exit(1);
}
if (place) {
  sets.push("landmark='Blue gate opposite the pharmacy'", "gate_code='B-2291'", "instruction='Ring the bell twice.'");
}
const sql = `UPDATE cards SET ${sets.join(", ")} WHERE id = (SELECT id FROM cards ORDER BY created_at DESC, rowid DESC LIMIT 1)`;

const run = spawnSync("yarn", ["wrangler", "d1", "execute", "dropnod", "--local", "-c", "worker/wrangler.jsonc", "--command", `"${sql}"`], {
  stdio: "inherit",
  shell: true,
});
if (run.status === 0) console.log(`\nNewest local card is now ${status}. Reload its page.`);
process.exit(run.status ?? 1);
