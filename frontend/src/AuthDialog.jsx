// Sign in / create account. POST /api/auth/login or /api/auth/signup returns a token.
import { useEffect, useRef, useState } from "react";
import { sendJson, writeToken } from "./api.js";

export default function AuthDialog({ mode, onModeChange, onClose }) {
  const dialog = useRef(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const signup = mode === "signup";

  useEffect(() => {
    if (mode && !dialog.current.open) dialog.current.showModal();
    if (!mode && dialog.current.open) dialog.current.close();
    setError("");
  }, [mode]);

  async function submit(event) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    setError("");
    setBusy(true);
    try {
      const result = await sendJson(`/api/auth/${mode}`, "POST", signup ? data : { email: data.email, password: data.password });
      if (!result.ok) {
        setError(result.body.error || `Something went wrong (HTTP ${result.status}).`);
        return;
      }
      writeToken(result.body.token);
      // Like a real site: signing in takes you to your portal; new students get a welcome first.
      location.href = signup ? "portal.html?welcome" : "portal.html";
    } catch {
      setError("The backend is not reachable. Is it running? Try: docker compose ps");
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog
      className="auth-dialog"
      ref={dialog}
      aria-labelledby="auth-title"
      onClose={onClose}
      onClick={(event) => event.target === dialog.current && onClose()}   // click on the dark backdrop
    >
      <form className="auth-form" onSubmit={submit} noValidate>
        <button className="auth-close" type="button" aria-label="Close" onClick={onClose}>×</button>
        <p className="eyebrow">YOUR ACCOUNT</p>
        <h2 id="auth-title">{signup ? "Create your account" : "Sign in"}</h2>
        <p className="auth-intro">
          {signup ? "Join the cohort for free. Here is what you get:" : "Welcome back. Your progress is saved to your account in MongoDB."}
        </p>
        <div className="auth-tabs" role="tablist">
          <button type="button" role="tab" className={signup ? "" : "is-active"} aria-selected={!signup} onClick={() => onModeChange("login")}>Sign in</button>
          <button type="button" role="tab" className={signup ? "is-active" : ""} aria-selected={signup} onClick={() => onModeChange("signup")}>Create account</button>
        </div>
        {signup && (
          <>
            <ul className="auth-perks">
              <li><strong>Live weekend classes</strong><span>Saturday &amp; Sunday, 2–5 PM</span></li>
              <li><strong>23 real-world scenarios</strong><span>Git and Linux workbooks to download</span></li>
              <li><strong>Your progress, saved</strong><span>Scenarios done and classes attended</span></li>
            </ul>
            <label className="auth-field">
              <span>Name</span>
              <input type="text" name="name" autoComplete="name" maxLength={60} required autoFocus />
            </label>
          </>
        )}
        <label className="auth-field">
          <span>Email</span>
          <input type="email" name="email" autoComplete="email" required autoFocus={!signup} />
        </label>
        <label className="auth-field">
          <span>Password</span>
          <input type="password" name="password" autoComplete={signup ? "new-password" : "current-password"} minLength={8} required />
        </label>
        {error && <p className="auth-error" role="alert">{error}</p>}
        <button className="button button-primary auth-submit" type="submit" disabled={busy}>
          {busy ? (signup ? "Creating account…" : "Signing in…") : (signup ? "Create account" : "Sign in")}
        </button>
      </form>
    </dialog>
  );
}
