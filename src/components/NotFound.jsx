import { D } from "../constants.js";
import { LegalShell } from "./Shell.jsx";

export function NotFound() {
  return (
    <LegalShell title="Page not found">
      <p style={{ marginBottom: 14 }}>
        That page is not part of the Awen Energy Fresno PG&amp;E report.
      </p>
      <p>
        <a href="/" style={{ color: D.teal }}>Return to the report</a>
      </p>
    </LegalShell>
  );
}
