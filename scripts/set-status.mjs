// Sets the newest card in your LOCAL database to a status, so you can look at each screen before the
// buttons that change status exist. Usage: yarn try:status CONFIRMED
//   statuses: AWAITING_BUYER, CONFIRMED, RESCHEDULE_REQUESTED, DELIVERED, CANCELLED
// Extra switches (combine them with a status):
//   --place      fill in a landmark, gate code and instruction
//   --open-street a landmark and note but no gate code (the rider's "Where to stop")
//   --no-place   remove every direction, including the map pin
//   --pin        add a map pin (in Lagos)
//   --no-phone   remove the customer's number
//   --no-pin     with DELIVERED: closed without the PIN, with a reason (what the vendor sees)
//   --attempts N use N of the rider's 5 PIN tries (4 leaves one; 5 locks the pass). Without it, none are used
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
  console.log(`Usage: yarn try:status <${valid.join(" | ")}> [--place | --open-street | --no-place] [--pin] [--no-phone] [--attempts 0-5] [--no-pin] [--passed | --future] [--note-only]`);
  process.exit(1);
}

// Every status starts from a clean slate, so moving between them never trips a database rule.
const sets = [
  `status='${status}'`,
  "delivered_at=" + (status === "DELIVERED" ? "unixepoch()" : "NULL"),
  "delivered_via=" + (status === "DELIVERED" ? (flag("--no-pin") ? "'NO_PIN'" : "'PIN'") : "NULL"),
  "no_pin_reason=" + (status === "DELIVERED" && flag("--no-pin") ? "'Left with security'" : "NULL"),
  "reschedule_start=" + (status === "RESCHEDULE_REQUESTED" && !flag("--note-only") ? "window_start + 7200" : "NULL"),
  "reschedule_note=" + (status === "RESCHEDULE_REQUESTED" ? "'Please can it be later? I will be at work.'" : "NULL"),
];
if (flag("--passed")) sets.push("window_start=unixepoch()-14400", "window_end=unixepoch()-7200", "expires_at=unixepoch()+86400");
if (flag("--future")) sets.push("window_start=(unixepoch()/3600+26)*3600", "window_end=(unixepoch()/3600+26)*3600+7200");
if (flag("--no-pin") && status !== "DELIVERED") {
  console.log("--no-pin only goes with DELIVERED.");
  process.exit(1);
}
if (flag("--passed") && flag("--future")) {
  console.log("Choose --passed or --future, not both.");
  process.exit(1);
}
if (place) {
  sets.push("landmark='Blue gate opposite the pharmacy'", "gate_code='B-2291'", "instruction='Ring the bell twice.'");
}
if (flag("--open-street")) {
  sets.push("landmark='Yellow house beside the vulcaniser, after the junction'", "gate_code=NULL", "instruction='Leave with my neighbour.'");
}
if (flag("--no-place")) sets.push("landmark=NULL", "gate_code=NULL", "instruction=NULL", "lat=NULL", "lng=NULL");
if (flag("--pin")) sets.push("lat=6.5244", "lng=3.3792");
if (flag("--no-phone")) sets.push("buyer_phone=NULL");
const attempts = process.argv.includes("--attempts") ? Number(process.argv[process.argv.indexOf("--attempts") + 1]) : 0;
if (!Number.isInteger(attempts) || attempts < 0 || attempts > 5) {
  console.log("--attempts takes a whole number from 0 to 5.");
  process.exit(1);
}
sets.push(`pin_attempts=${attempts}`);
const sql = `UPDATE cards SET ${sets.join(", ")} WHERE id = (SELECT id FROM cards ORDER BY created_at DESC, rowid DESC LIMIT 1)`;

const run = spawnSync("yarn", ["wrangler", "d1", "execute", "dropnod", "--local", "-c", "worker/wrangler.jsonc", "--command", `"${sql}"`], {
  stdio: "inherit",
  shell: true,
});
if (run.status === 0) console.log(`\nNewest local card is now ${status}. Reload its page.`);
process.exit(run.status ?? 1);
