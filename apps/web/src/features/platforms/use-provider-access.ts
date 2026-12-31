import { useEffect, useState } from "react";
import { z } from "zod";
import { request } from "../../services/account";

const discovery = z.object({ capabilities: z.array(z.string()) });

// Public links, channel consent and private imports have independent switches.
// A failed lookup must leave owner cleanup and manual linking available.
export function useProviderAccess(sample: boolean, refresh = 0) {
  const [flags, set] = useState<string[]>();
  useEffect(() => {
    if (sample) return;
    const controller = new AbortController();
    request(
      "capabilities",
      "GET",
      undefined,
      AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]),
    )
      .then((data) => {
        if (!controller.signal.aborted) set(discovery.parse(data).capabilities);
      })
      .catch(() => {
        if (!controller.signal.aborted) set([]);
      });
    return () => controller.abort();
  }, [sample, refresh]);
  const connect =
    !!flags?.includes("integrations.account_connections") &&
    !!flags.includes("integrations.youtube");
  return {
    checking: !sample && flags === undefined,
    connect,
    statistics: connect && !!flags?.includes("integrations.analytics"),
    manual: !!flags?.includes("integrations.manual_refresh"),
    reports: !!flags?.includes("analytics.providers"),
    canImport: sample || (connect && !!flags?.includes("integrations.imports")),
  };
}
