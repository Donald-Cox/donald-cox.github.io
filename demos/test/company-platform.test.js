/* Scenario test for demos/06-company-platform.html
 *
 * Run:  node demos/test/company-platform.test.js
 * Exit: 0 all green, 1 something regressed.
 */
"use strict";
const fs = require("fs");
const vm = require("vm");
const path = require("path");

const html = fs.readFileSync(path.join(__dirname, "..", "06-company-platform.html"), "utf8");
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
vm.runInContext(script + "\n;globalThis.__api = { STATE, DESKS, TABS, EVENTS, REQUESTS, request, fire, finish, deskItems, waiting, can, draw, resetAll };", sandbox);
const api = sandbox.__api;
const text = n => (n.textContent || "") + n.kids.map(text).join(" ");
const ids = html.match(/ id="[^"]+"/g).map(s => s.slice(5, -1));

let failed = 0;
function check(desc, cond, detail) {
  if (!cond) failed++;
  console.log((cond ? "  ok   " : "  FAIL ") + desc + (cond || detail === undefined ? "" : "   got: " + detail));
}
check("every element the script asks for is on the page", Object.keys(NODES).every(id => ids.indexOf(id) >= 0), Object.keys(NODES).filter(id => ids.indexOf(id) < 0).join(", "));

/* ---- one event, every desk that needs it ---- */
api.resetAll(); api.fire("lowstock"); api.draw();
check("the desk that must act gets a task", api.deskItems("machining")[0].act === true);
check("desks that only need to know get information", api.deskItems("marketing")[0].act === false && api.deskItems("service")[0].act === false);
check("an unrelated desk sees nothing", api.deskItems("shipping").length === 0);
check("the same event is recorded once", api.fire("lowstock") === false && api.STATE.open.length === 1);
check("a desk that was only informed cannot close it", api.finish("marketing", "lowstock") === false && api.STATE.open.length === 1);
check("the acting desk closes it for everyone", api.finish("machining", "lowstock") === true && api.deskItems("marketing").length === 0);

/* ---- the owner ---- */
api.resetAll(); api.EVENTS.forEach(e => api.fire(e.id)); api.draw();
check("nothing waits on the owner with every event open", api.waiting("owner") === 0);
check("the owner can still see all of it", api.deskItems("owner").length === api.EVENTS.length);
check("every event has a desk that must act", api.EVENTS.every(e => Object.keys(e.act).length > 0));
check("every desk named by an event exists", api.EVENTS.every(e => Object.keys(e.act).concat(Object.keys(e.info)).every(d => api.DESKS[d])));

/* ---- permissions ---- */
api.resetAll();
const pairs = []; Object.keys(api.DESKS).forEach(d => api.REQUESTS.forEach(r => pairs.push([d, r])));
check("the server answers exactly what each sign-in allows", pairs.every(p => api.request(p[0], p[1].id, false).ok === api.can(p[0], p[1].cap)));
check("machining is refused customer invoices", api.request("machining", "invoices", false).ok === false);
const leak = api.request("machining", "invoices", true);
check("with only hidden buttons, the same request gets through", leak.ok === true && leak.allowed === false);
check("every permission has a tab name", Object.keys(api.DESKS).every(d => api.DESKS[d].caps.every(c => api.TABS[c])));

/* ---- the controls on the page ---- */
api.resetAll(); api.draw();
sandbox.document.getElementById("swScreen").checked = true;
sandbox.document.getElementById("asks").kids[0].on.click();
check("the page says a leaked request should not have worked", /should not have/.test(text(sandbox.document.getElementById("answer"))));
sandbox.document.getElementById("reset").on.click();
check("reset clears the switch and the record", sandbox.document.getElementById("swScreen").checked === false && api.STATE.log.length === 0);

console.log(failed ? "\n" + failed + " failing" : "\nall green");
process.exit(failed ? 1 : 0);
