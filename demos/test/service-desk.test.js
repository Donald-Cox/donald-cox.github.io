/* Scenario test for demos/07-service-desk.html
 *
 * Run:  node demos/test/service-desk.test.js
 * Exit: 0 all green, 1 something regressed.
 */
"use strict";
const fs = require("fs");
const vm = require("vm");
const path = require("path");

const html = fs.readFileSync(path.join(__dirname, "..", "07-service-desk.html"), "utf8");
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
vm.runInContext(script + "\n;globalThis.__api = { STATE, CUSTOMERS, photograph, matchCustomer, server, checkIn, choose, approve, change, reprint, partArrived, advance, jobsWaiting, draw, resetAll };", sandbox);
const api = sandbox.__api;
const text = n => (n.textContent || "") + n.kids.map(text).join(" ");
const ids = html.match(/ id="[^"]+"/g).map(s => s.slice(5, -1));

let failed = 0;
function check(desc, cond, detail) {
  if (!cond) failed++;
  console.log((cond ? "  ok   " : "  FAIL ") + desc + (cond || detail === undefined ? "" : "   got: " + detail));
}
check("every element the script asks for is on the page", Object.keys(NODES).every(id => ids.indexOf(id) >= 0), Object.keys(NODES).filter(id => ids.indexOf(id) < 0).join(", "));

function job(card, work, nameOnly) { api.photograph(card); api.STATE.work = work || "calibrate"; const j = api.checkIn(!!nameOnly); api.draw(); return j; }

/* ---- reading the ID ---- */
api.resetAll();
check("the reader returns a name and a street only", JSON.stringify(Object.keys(api.photograph("dana"))) === JSON.stringify(["name", "street"]));
check("a blurry photo fills nothing", api.photograph("blur") === null && api.STATE.form.name === "" && api.STATE.form.street === "");
check("an empty form cannot check in", api.checkIn(false) === null && api.STATE.jobs.length === 0);

/* ---- who is this ---- */
check("one sure match links by itself", job("dana").customer === "C-201");
check("a shared name is settled by the street", job("sam").customer === "C-203");
const lee = job("lee");
check("two exact matches wait for a person", lee.customer === null && lee.match.options.length === 2);
const riley = job("riley");
check("nobody on file waits for a person", riley.customer === null && riley.match.state === "new");
check("a right name at a wrong street does not link", api.matchCustomer("Dana Whitlock", "9 Mill Lane", false).state === "ask");
check("break it: the name alone links the wrong Sam", job("sam", "calibrate", true).customer === "C-202");

/* ---- approve and print ---- */
check("an unlinked job cannot be approved", api.approve(lee) === false && lee.sheets === 0);
api.choose(lee, "C-204");
check("a person's choice lets it be approved", api.approve(lee) === true && lee.sheets === 1);
check("approving twice prints one sheet", api.approve(lee) === false && lee.sheets === 1);
api.change(lee); api.draw();
check("a change marks the sheet out of date and prints nothing", lee.stale === true && lee.sheets === 1);
check("printing again takes a press", api.reprint(lee) === true && lee.sheets === 2 && api.reprint(lee) === false);

/* ---- parts and stages ---- */
api.resetAll(); const a = job("dana", "rod"), b = job("dana", "calibrate");
check("the red number counts jobs waiting on parts", api.jobsWaiting() === 1);
check("a job cannot move before approval", api.advance(a) === false && a.stage === 0);
api.approve(a); api.advance(a);
check("a job waiting on a part cannot be ready", api.advance(a) === false && a.stage === 1);
api.partArrived(a); api.draw();
check("the part clears the count and the job moves on", api.jobsWaiting() === 0 && api.advance(a) === true && a.stage === 2);
api.advance(a); api.draw();
check("picked up is the last stage", a.stage === 3 && api.advance(a) === false);

/* ---- the tablet's permissions ---- */
check("the tablet can start a job", api.server("tablet", "job.create").ok === true);
check("the tablet is refused everything else", ["job.list", "customer.open", "job.approve", "anything"].every(x => api.server("tablet", x).ok === false));
sandbox.document.getElementById("tryList").on.click();
check("the page shows the refusal", /Refused/.test(text(sandbox.document.getElementById("tryNote"))));

console.log(failed ? "\n" + failed + " failing" : "\nall green");
process.exit(failed ? 1 : 0);
