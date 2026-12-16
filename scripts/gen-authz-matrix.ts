/**
 * Regenerates the role-permission table in docs/AUTHORIZATION_MATRIX.md from
 * ROLE_PERMISSIONS so the document cannot drift from the code:
 *   pnpm docs:authz
 */
import { readFileSync, writeFileSync } from "node:fs";
import { PERMISSIONS, ROLE_PERMISSIONS, ROLES } from "../src/server/permissions/policy";

const file = "docs/AUTHORIZATION_MATRIX.md";
const header = "| Permission | Owner | Admin | Legal admin | Lawyer | Legal ops | Member | Viewer | Ext. counsel |\n|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|\n";
const rows = PERMISSIONS.map((p) => `| \`${p}\` |${ROLES.map((r) => (ROLE_PERMISSIONS[r].has(p) ? " ● |" : "  |")).join("")}`).join("\n") + "\n";
const doc = readFileSync(file, "utf8");
const start = doc.indexOf(header);
if (start < 0) throw new Error("Permission table header not found");
const end = doc.indexOf("\n\n", start + header.length);
writeFileSync(file, doc.slice(0, start) + header + rows + doc.slice(end + 1));
console.log(`Wrote ${PERMISSIONS.length} permissions × ${ROLES.length} roles to ${file}`);
