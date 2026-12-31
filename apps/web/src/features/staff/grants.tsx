import { useState } from "react";
import {
  permissions,
  scoped,
  standing,
  proposal,
  type Write,
  type Grant,
  type Approval,
} from "./access";
import { words, when } from "./model";
import { Session } from "./session";

export function Reference() {
  return (
    <label>
      Audit reference
      <input
        name="reference"
        required
        placeholder="CASE-123"
        pattern={String.raw`[A-Za-z][A-Za-z0-9_\-]{2,79}`}
        maxLength={80}
      />
      <small>
        Use an opaque case or change ID. Leave out personal details and secrets.
      </small>
    </label>
  );
}

export function GrantForm({
  roles,
  existing,
  write,
}: {
  roles: string[];
  existing?: Grant;
  write: Write;
}) {
  const [role, choose] = useState("");
  const [limited, limit] = useState(false);
  const [temporary, time] = useState(false);
  const [error, warn] = useState("");
  return (
    <form
      className="caseBox"
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        const parsed = proposal.safeParse({
          account_id:
            existing?.account ??
            String(data.get("account")).trim().toLowerCase(),
          role,
          scope: String(data.get("scope") ?? "*").toLowerCase(),
          minutes: Number(data.get("minutes")),
          version: existing?.version ?? 0,
        });
        if (!parsed.success || !roles.includes(role)) {
          warn("Check the account ID, scope and duration.");
          return;
        }
        write(
          "propose",
          String(data.get("reference")),
          parsed.data.account_id,
          parsed.data,
        );
      }}
    >
      {existing ? (
        <p>
          Account · {existing.account} · Version {existing.version}
        </p>
      ) : (
        <label>
          Verified account ID
          <input required name="account" placeholder="Account UUID" />
        </label>
      )}
      <label>
        Role
        <select
          required
          value={role}
          onChange={(e) => {
            choose(e.target.value);
            limit(false);
            time(false);
          }}
        >
          <option value="">Choose a role</option>
          {roles.map((r) => (
            <option key={r} value={r}>
              {words(r)}
            </option>
          ))}
        </select>
      </label>
      {role && <p>{permissions[role]}</p>}
      {scoped.has(role) && (
        <label className="caseCheck">
          <input
            type="checkbox"
            checked={limited}
            onChange={(e) => limit(e.target.checked)}
          />
          Restrict to one resource
        </label>
      )}
      {limited ? (
        <label>
          Resource ID
          <input name="scope" required placeholder="Resource UUID" />
        </label>
      ) : (
        <p>Scope · Global</p>
      )}
      {role && role !== "owner" && (
        <label className="caseCheck">
          <input
            type="checkbox"
            checked={temporary}
            onChange={(e) => time(e.target.checked)}
          />
          Temporary access
        </label>
      )}
      {temporary ? (
        <label>
          Minutes
          <input type="number" name="minutes" required min={1} max={60} />
        </label>
      ) : (
        <p>Duration · No expiry</p>
      )}
      <Reference />
      {error && <p role="alert">{error}</p>}
      <button className="caseSubmit">Propose grant</button>
    </form>
  );
}

export function Grants({
  items,
  roles,
  write,
}: {
  items: Grant[];
  roles: string[];
  write: Write;
}) {
  return (
    <>
      <details className="staffPanel">
        <summary>Invite a new staff member</summary>
        <p>
          For existing staff, propose a role from their grant below. Another
          administrator must approve before acceptance.
        </p>
        <GrantForm roles={roles} write={write} />
      </details>
      <h2>Staff grants</h2>
      {items.map((g) => (
        <section className="staffPanel" key={g.id}>
          <span className="grantCC">{standing(g)}</span>
          <h3>{words(g.role)}</h3>
          <p>Account · {g.account}</p>
          <p>
            Scope · {g.scope === "*" ? "Global" : g.scope} · Version {g.version}
          </p>
          <p>Last active · {when(g.last_active)}</p>
          {g.revoked_at ? (
            <p>Revoked · {when(g.revoked_at)}</p>
          ) : (
            <p>
              Review due · {when(g.review_due)} ·{" "}
              {g.expires_at ? "Expires " + when(g.expires_at) : "No expiry"}
            </p>
          )}
          <details>
            <summary>Propose another role</summary>
            <GrantForm roles={roles} write={write} existing={g} />
          </details>
          {!g.revoked_at && (
            <details>
              <summary>Revoke grant</summary>
              <form
                className="caseBox"
                onSubmit={(e) => {
                  e.preventDefault();
                  write(
                    "revoke",
                    String(new FormData(e.currentTarget).get("reference")),
                    g.id,
                  );
                }}
              >
                <Reference />
                <label className="caseCheck">
                  <input type="checkbox" required />
                  Immediately remove this grant and end the recipient’s staff
                  session.
                </label>
                <button className="caseSubmit">Confirm revocation</button>
              </form>
            </details>
          )}
        </section>
      ))}
    </>
  );
}

export function Approvals({
  items,
  write,
  sample,
}: {
  items: Approval[];
  write: Write;
  sample: boolean;
}) {
  return (
    <>
      <h2>Proposals and invitations</h2>
      <p>
        {sample
          ? "Preview a different administrator’s review."
          : "Only a different administrator can approve. Share the approved invitation ID privately with the recipient."}
      </p>
      {items.map((a) => (
        <section key={a.id} className="staffPanel">
          <span className="grantCC">
            {a.approver ? "Invited" : "Pending approval"}
          </span>
          <h3>{words(a.role)}</h3>
          <p>
            Account · {a.target} · Version {a.version}
          </p>
          <p>
            Scope · {a.scope === "*" ? "Global" : a.scope} ·{" "}
            {a.minutes ? a.minutes + " minutes" : "No expiry"}
          </p>
          <p>Proposed by · {a.proposer}</p>
          <p>Reference · {a.reference}</p>
          <p>Expires · {when(a.expires_at)}</p>
          {a.approver ? (
            <>
              <p>Approved by · {a.approver}</p>
              <p>
                Invitation ID · <code>{a.id}</code>
              </p>
            </>
          ) : (
            <details>
              <summary>Review proposal</summary>
              <form
                className="caseBox"
                onSubmit={(e) => {
                  e.preventDefault();
                  write(
                    "approve",
                    String(new FormData(e.currentTarget).get("reference")),
                    a.id,
                  );
                }}
              >
                <Reference />
                <label className="caseCheck">
                  <input required type="checkbox" />I independently reviewed
                  this role, duration and scope.
                </label>
                <button className="caseSubmit">Approve invitation</button>
              </form>
            </details>
          )}
        </section>
      ))}
    </>
  );
}

export function Invitation({
  write,
  sample,
}: {
  write: Write;
  sample: boolean;
}) {
  const [info, set] = useState<{ id: string; ref: string }>();
  return (
    <section className="staffPanel caseBox">
      <h2>Accept an invitation</h2>
      <p>
        {sample
          ? "Use a fictional approved invitation ID to simulate the recipient."
          : "Sign in with the invited account. Confirm the role and scope with your administrator before accepting."}
      </p>
      {info ? (
        <Session onVerified={() => write("accept", info.ref, info.id)} />
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            const id = String(data.get("invitation")).trim().toLowerCase(),
              ref = String(data.get("reference"));
            if (sample) write("accept", ref, id);
            else set({ id, ref });
          }}
        >
          <label>
            Invitation ID
            <input
              name="invitation"
              required
              pattern="[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12}"
            />
          </label>
          <Reference />
          <button className="caseSubmit">
            {sample ? "Accept invitation" : "Continue to verification"}
          </button>
        </form>
      )}
    </section>
  );
}
