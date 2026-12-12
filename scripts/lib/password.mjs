// Password policy for local user creation. Mirrors supabase/config.toml: minimum_password_length = 10, password_requirements = "lower_upper_letters_digits".
export const MIN_PASSWORD_LENGTH = 10;
/** Returns a list of problems (empty = acceptable). Never includes the password itself. */
export function passwordProblems(pw) {
  const p = [];
  if (typeof pw !== "string" || pw.length < MIN_PASSWORD_LENGTH) p.push(`at least ${MIN_PASSWORD_LENGTH} characters`);
  if (typeof pw === "string") {
    if (!/[a-z]/.test(pw)) p.push("a lowercase letter");
    if (!/[A-Z]/.test(pw)) p.push("an uppercase letter");
    if (!/[0-9]/.test(pw)) p.push("a digit");
    if (pw.length > 72) p.push("at most 72 characters");
  }
  return p;
}
export const validEmail = (e) => typeof e === "string" && e.length <= 254 && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e);
