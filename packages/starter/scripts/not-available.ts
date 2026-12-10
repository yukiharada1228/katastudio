// `node scripts/not-available.ts <script> <hint>`: a script name the contract reserves (README "Scripts contract")
// whose command this template version does not have yet. It does nothing, says so on stderr and exits with 2, so
// that a caller can tell it apart from a check that ran and failed (1) or passed (0).
const [name = "this script", ...hint] = process.argv.slice(2);
process.stderr.write(`"npm run ${name}" is not available in this template version.${hint.length > 0 ? ` ${hint.join(" ")}` : ""}\n`);
process.exit(2);
