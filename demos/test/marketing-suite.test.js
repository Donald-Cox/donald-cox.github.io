/* Scenario test for demos/08-marketing-suite.html
 *
 * Run:  node demos/test/marketing-suite.test.js
 * Exit: 0 all green, 1 something regressed.
 */
"use strict";
const fs = require("fs");
const vm = require("vm");
const path = require("path");

const html = fs.readFileSync(path.join(__dirname, "..", "08-marketing-suite.html"), "utf8");
const blocks = html.match(/<script>[\s\S]*?<\/script>/g) || [];
if (blocks.length !== 1) { console.error("expected exactly one script block, found " + blocks.length); process.exit(1); }
const script = blocks[0].replace(/^<script>/, "").replace(/<\/script>$/, "");

/* Enough of a page for the script to draw on, so a drawing error fails here too. */
function makeNode() {
  const n = { kids: [], checked: false, value: "", textContent: "", className: "", disabled: false, style: {}, on: {},
    appendChild(c) { n.kids.push(c); return c; }, removeChild(c) { n.kids.splice(n.kids.indexOf(c), 1); },
    setAttribute() {}, addEventListener(t, f) { n.on[t] = f; }, get firstChild() { return n.kids[0] || null; } };
  return n;
}
const NODES = {};
const sandbox = { console, document: { getElementById: id => NODES[id] || (NODES[id] = makeNode()), createElement: () => makeNode() } };
vm.createContext(sandbox);
vm.runInContext(script + "\n;globalThis.__api = { STATE, SET, CARTS, BUYERS, judge, due, approve, approvalState, send, flood, skipDays, place, draw, resetAll };", sandbox);
const api = sandbox.__api;
const text = n => (n.textContent || "") + n.kids.map(text).join(" ");
const ids = html.match(/ id="[^"]+"/g).map(s => s.slice(5, -1));

let failed = 0;
function check(desc, cond, detail) {
  if (!cond) failed++;
  console.log((cond ? "  ok   " : "  FAIL ") + desc + (cond || detail === undefined ? "" : "   got: " + detail));
}
check("every element the script asks for is on the page", Object.keys(NODES).every(id => ids.indexOf(id) >= 0), Object.keys(NODES).filter(id => ids.indexOf(id) < 0).join(", "));

const who = n => api.CARTS.find(c => c.who.indexOf(n) === 0), why = n => api.judge(who(n)).why;

/* ---- who gets it ---- */
api.resetAll();
check("two people qualify", api.due().map(c => c.who).join() === "Avery P.,Blake R.", api.due().map(c => c.who).join());
check("each skip gives its own reason", why("Devon") === "Not a subscriber" && why("Emery") === "Still shopping" && why("Finley") === "Bought it since" && why("Gray") === "Emailed 3 days ago" && why("Harper") === "Out of stock" && why("Indigo") === "Cart is too old");
check("a held-back person would otherwise qualify", api.judge(who("Casey")).k === "hold");

/* ---- approval ---- */
check("nothing sends without approval", api.send(false).sent === 0);
api.approve(); api.draw();
check("an approved email sends to those people", api.send(false).sent === 2);
check("the same people are not emailed twice", api.send(false).sent === 0 && why("Avery") === "Just emailed");
api.resetAll(); api.approve(); api.STATE.words += " One more word.";
check("changing a word clears the approval", api.approvalState(false) === "changed" && api.send(false).sent === 0);
const bad = api.send(true);
check("break it: an old approval lets new wording out", bad.sent === 2 && api.STATE.result.bad === true);
api.resetAll(); api.approve(); api.STATE.maxIdle = 96;
check("changing the audience clears the approval", api.approvalState(false) === "changed" && api.send(false).sent === 0);
api.resetAll(); api.approve(); api.flood();
check("a flood of carts goes over the limit and stops", api.due().length > api.STATE.approval.cap && api.send(false).sent === 0);
check("the limit holds even with the switch on", api.send(true).sent === 0);
api.resetAll(); api.approve(); api.skipDays(api.SET.approvalDays);
check("the approval lasts through its last day", api.approvalState(false) === "good");
api.skipDays(1);
check("and runs out the day after", api.approvalState(true) === "expired" && api.send(true).sent === 0);
api.resetAll(); api.STATE.words = "   ";
check("an empty email cannot be approved", api.approve() === false && api.STATE.approval === null);

/* ---- targeting ---- */
api.resetAll(); const p = api.BUYERS.map(api.place);
check("a clear pattern is placed", p[0].group === "Abrasives" && p[0].share >= api.SET.clear);
check("recent buying outweighs older buying", p[1].group === "Torque heads", p[1].group + " " + p[1].share);
check("a close call is left alone", p[2].group === null && p[2].share > 0);
check("no history means no guess", p[3].group === null && p[3].share === 0);
check("targeting never marks anyone as emailed", Object.keys(api.STATE.mailed).length === 0);

/* ---- the buttons on the page ---- */
const $ = id => sandbox.document.getElementById(id);
api.resetAll(); api.draw(); $("approve").on.click(); $("brWords").on.click(); $("send").on.click();
check("approve, change a word, send: the page refuses", /changed after it was approved/.test(text($("result"))));
$("reset").on.click(); $("approve").on.click(); $("brTime").on.click(); $("send").on.click();
check("approve, skip ahead, send: the page refuses", /ran out/.test(text($("result"))));

console.log(failed ? "\n" + failed + " failing" : "\nall green");
process.exit(failed ? 1 : 0);
