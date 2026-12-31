import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import type { Account } from "./model";

export function VerificationLink({
  profile,
  sample,
}: {
  profile: Account;
  sample: boolean;
}) {
  return (
    <Link className="lineCC" href="/account/verification">
      <ShieldCheck aria-hidden />
      <span>
        Artist verification
        <small>
          {sample
            ? profile.campus +
              " · " +
              (profile.previewVerifiedCampus === profile.campus
                ? "Student verified"
                : "Verification required")
            : "View verification status"}
        </small>
      </span>
      ›
    </Link>
  );
}
