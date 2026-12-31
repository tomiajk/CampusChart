import { AccountError } from "../../services/account";
export function failure(e: unknown) {
  const message = failureMessage(e);
  return e instanceof AccountError && e.requestId
    ? message + " Request ID " + e.requestId
    : message;
}
function failureMessage(e: unknown) {
  if (!(e instanceof AccountError))
    return "Check the required details and try again.";
  if (e.status === 409)
    return "This case changed, was already submitted or is no longer eligible. Refresh and check its status.";
  if (e.status === 401) return "Sign in to continue.";
  if (e.status === 404)
    return "This action or reference is unavailable. Check your access and try again later.";
  return e.message;
}
export function Statement({
  label,
  short = false,
  sample = false,
}: {
  label: string;
  short?: boolean;
  sample?: boolean;
}) {
  return (
    <>
      <label>
        {label}
        <textarea
          name="explanation"
          required
          maxLength={short ? 200 : 2000}
          rows={short ? 3 : 5}
        />
      </label>
      {!short && !sample && (
        <label>
          Private reference (optional)
          <input name="reference" maxLength={500} />
        </label>
      )}
      <small>
        {sample
          ? "Demo only · Use sample details. Only receipt details are saved on this device."
          : "Do not include passwords or sensitive documents. No file uploads."}
      </small>
    </>
  );
}
