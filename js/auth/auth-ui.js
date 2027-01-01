/* Sign up, log in, and account screens — simple email + password login. */

import {
  consumeReturnHash,
  displayName,
  isAuthConfigured,
  isLoggedIn,
  sendPasswordReset,
  signInWithPassword,
  signOut,
  signUpWithPassword,
  updatePassword,
  getUser,
} from "./auth-service.js";
import { loadProfile } from "../db/profile-store.js";

function esc(text) {
  return String(text ?? "")
    .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}


const EYE_OPEN = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>`;
const EYE_CLOSED = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>`;

function passwordField(id, label, autocomplete, placeholder) {
  return `
          <label class="field-label" for="${id}">${label}</label>
          <div class="password-field">
            <input id="${id}" class="auth-input" type="password"
              autocomplete="${autocomplete}" placeholder="${placeholder}" required />
            <button type="button" class="eye-toggle" data-target="${id}"
              aria-label="Show ${label.toLowerCase()}" aria-pressed="false">${EYE_OPEN}</button>
          </div>`;
}

function bindEyeToggles() {
  document.querySelectorAll(".eye-toggle").forEach((button) => {
    button.addEventListener("click", () => {
      const input = document.getElementById(button.dataset.target);
      const show = input.type === "password";
      input.type = show ? "text" : "password";
      button.innerHTML = show ? EYE_CLOSED : EYE_OPEN;
      button.setAttribute("aria-pressed", String(show));
      button.setAttribute("aria-label",
        `${show ? "Hide" : "Show"} ${button.dataset.target === "confirm-password" ? "confirm password" : "password"}`);
      input.focus();
    });
  });
}

function setupNotice() {
  if (isAuthConfigured()) return "";
  return `
    <div class="auth-setup">
      <strong>Connect Supabase to turn on real sign up.</strong>
      <p>Create a free project, run <code>supabase/schema.sql</code>, then paste the
         Project URL and anon key into <code>js/config.js</code>. Full steps are in
         <code>docs/auth-setup.md</code>.</p>
    </div>`;
}

export function updateAuthHeader() {
  const slot = document.getElementById("auth-slot");
  if (!slot) return;
  if (isLoggedIn()) {
    const user = getUser();
    slot.innerHTML = `
      <a class="auth-user" href="#/account" title="Your account">${esc(displayName(user))}</a>
      <button type="button" class="btn btn-ghost btn-small" id="header-logout">Log out</button>`;
    document.getElementById("header-logout").addEventListener("click", async () => {
      await signOut();
      location.hash = "#/";
    });
  } else {
    slot.innerHTML = `
      <a class="btn btn-ghost btn-small" href="#/login">Log in</a>
      <a class="btn btn-small" href="#/signup">Sign up</a>`;
  }
}

function afterAuthSuccess() {
  // The auth-change listener may already have consumed the return hash
  // and navigated; consuming again would bounce the learner home.
  if (location.hash === "#/login" || location.hash === "#/signup") {
    location.hash = consumeReturnHash();
  }
}

function bindAuthForm(mode) {
  const isSignup = mode === "signup";
  const status = document.getElementById("auth-status");

  function setStatus(message, kind) {
    status.textContent = message || "";
    status.className = "auth-status" + (kind ? " " + kind : "");
  }

  let submitting = false;
  document.getElementById("auth-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    if (submitting) return; // double-click / Enter-key resubmit guard
    submitting = true;
    try {
      await handleAuthSubmit(event);
    } finally {
      submitting = false;
    }
  });

  async function handleAuthSubmit(event) {
    const email = document.getElementById("email").value.trim().toLowerCase();
    const password = document.getElementById("password").value;
    if (!isValidEmail(email)) {
      setStatus("Enter a valid email address, for example name@gmail.com.", "error");
      return;
    }
    if (password.length < 6) {
      setStatus("Password must be at least 6 characters.", "error");
      return;
    }
    const submitBtn = event.target.querySelector('button[type="submit"]');
    submitBtn.disabled = true;
    try {
      if (isSignup) {
        const fullName = document.getElementById("full-name").value.trim();
        const confirm = document.getElementById("confirm-password").value;
        if (password !== confirm) {
          setStatus("Both passwords do not match. Type the same password again.", "error");
          return;
        }
        setStatus("Creating your account…");
        const result = await signUpWithPassword(email, password, fullName);
        if (result.needsEmailConfirmation) {
          setStatus("Account created. Confirm your email from the link we sent, then log in.", "ok");
          return;
        }
        setStatus("Account created. Welcome to CodeRecall!", "ok");
      } else {
        setStatus("Logging you in…");
        await signInWithPassword(email, password);
        setStatus("Signed in.", "ok");
      }
      afterAuthSuccess();
    } catch (err) {
      setStatus(err.message, "error");
    } finally {
      submitBtn.disabled = false;
    }
  }

  const forgot = document.getElementById("forgot-password");
  if (forgot) {
    let sendingReset = false;
    forgot.addEventListener("click", async () => {
      if (sendingReset) return;
      sendingReset = true;
      try {
        await handleForgot();
      } finally {
        sendingReset = false;
      }
    });
    async function handleForgot() {
      const email = document.getElementById("email").value.trim().toLowerCase();
      if (!isValidEmail(email)) {
        setStatus("First type your email above, then tap Forgot password.", "error");
        return;
      }
      setStatus("Sending password reset email…");
      try {
        await sendPasswordReset(email);
        setStatus("Check your email for the password reset link.", "ok");
      } catch (err) {
        setStatus(err.message, "error");
      }
    }
  }
}

export function renderAuthPage(mode) {
  const app = document.getElementById("app");
  if (isLoggedIn()) {
    location.hash = "#/account";
    return;
  }
  const isSignup = mode === "signup";
  app.innerHTML = `
    <section class="auth-wrap">
      <div class="auth-card">
        <p class="auth-kicker">${isSignup ? "Create your account" : "Welcome back"}</p>
        <h1>${isSignup ? "Sign up to practice" : "Log in to CodeRecall"}</h1>
        <p class="muted">${isSignup
          ? "Simple sign up with email and password. No OTP, no waiting."
          : "Log in with the email and password you signed up with."}</p>
        ${setupNotice()}
        <form id="auth-form" class="auth-form">
          ${isSignup ? `
          <label class="field-label" for="full-name">Your name <span class="muted">(optional)</span></label>
          <input id="full-name" class="auth-input" type="text" autocomplete="name"
            placeholder="Your name" />` : ""}
          <label class="field-label" for="email">Email</label>
          <input id="email" class="auth-input" type="email" autocomplete="email"
            placeholder="you@gmail.com" required />
          ${passwordField("password", "Password", isSignup ? "new-password" : "current-password", "At least 6 characters")}
          ${isSignup ? `
          ${passwordField("confirm-password", "Confirm password", "new-password", "Type the same password")}` : ""}
          <button class="btn" type="submit">${isSignup ? "Create account" : "Log in"}</button>
        </form>
        ${isSignup ? "" : `
        <p class="auth-switch">
          <button type="button" class="btn btn-ghost btn-small" id="forgot-password">Forgot password?</button>
        </p>`}
        <p id="auth-status" class="auth-status" role="status" aria-live="polite"></p>
        <p class="auth-switch">
          ${isSignup
            ? `Already have an account? <a href="#/login">Log in</a>`
            : `New here? <a href="#/signup">Create an account</a>`}
        </p>
        <p class="small muted">Without an account you can still read every topic doc and question.
          Running and submitting code needs a signed-in account.</p>
      </div>
    </section>`;
  bindAuthForm(mode);
  bindEyeToggles();
  window.scrollTo(0, 0);
}

export async function renderAccountPage() {
  const app = document.getElementById("app");
  if (!isLoggedIn()) {
    location.hash = "#/login";
    return;
  }
  const user = getUser();
  const profile = await loadProfile(user.id);
  if (location.hash !== "#/account") return; // navigated away meanwhile
  app.innerHTML = `
    <section class="auth-wrap">
      <div class="auth-card">
        <p class="auth-kicker">Your account</p>
        <h1>${esc(displayName(user))}</h1>
        <dl class="account-list">
          <div><dt>Email</dt><dd>${esc(profile?.email || user.email || "Not added")}</dd></div>
          <div><dt>Signed in with</dt><dd>Email + password</dd></div>
        </dl>
        <p class="muted">Your solved questions and confidence stay with this account.
          Next time, log in with the same email and password.</p>
        <div class="actions">
          <a class="btn" href="#/">Go to roadmap</a>
          <button class="btn btn-ghost" type="button" id="account-logout">Log out</button>
        </div>
      </div>
    </section>`;
  document.getElementById("account-logout").addEventListener("click", async () => {
    await signOut();
    location.hash = "#/";
  });
  window.scrollTo(0, 0);
}

export function authGateHtml() {
  return `
    <div class="auth-gate" id="auth-gate">
      <strong>Sign up or log in to run and submit code.</strong>
      <p>You can still read this question. Practice, test cases, and saved progress unlock after login.</p>
      <div class="actions">
        <a class="btn btn-small" href="#/signup">Sign up</a>
        <a class="btn btn-ghost btn-small" href="#/login">Log in</a>
      </div>
    </div>`;
}

export function renderResetPasswordPage() {
  const app = document.getElementById("app");
  if (!isLoggedIn()) {
    app.innerHTML = `
    <section class="auth-wrap"><div class="auth-card">
      <p class="auth-kicker">Reset password</p>
      <h1>Link expired or not opened</h1>
      <p class="muted">Open the reset link from your email again, or go to
        Log in and tap Forgot password to get a new link.</p>
      <p class="auth-switch"><a href="#/login">Go to Log in</a></p>
    </div></section>`;
    return;
  }
  app.innerHTML = `
    <section class="auth-wrap"><div class="auth-card">
      <p class="auth-kicker">Reset password</p>
      <h1>Set a new password</h1>
      <form id="reset-form" class="auth-form">
        ${passwordField("password", "New password", "new-password", "At least 6 characters")}
        ${passwordField("confirm-password", "Confirm password", "new-password", "Type the same password")}
        <button class="btn" type="submit">Save new password</button>
      </form>
      <p id="auth-status" class="auth-status" role="status" aria-live="polite"></p>
    </div></section>`;
  bindEyeToggles();
  const status = document.getElementById("auth-status");
  let resetting = false;
  document.getElementById("reset-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    if (resetting) return;
    resetting = true;
    try {
      await handleReset(event);
    } finally {
      resetting = false;
    }
  });
  async function handleReset(event) {
    const password = document.getElementById("password").value;
    const confirm = document.getElementById("confirm-password").value;
    const setStatus = (m, k) => { status.textContent = m; status.className = "auth-status" + (k ? " " + k : ""); };
    if (password.length < 6) { setStatus("Password must be at least 6 characters.", "error"); return; }
    if (password !== confirm) { setStatus("Both passwords do not match. Type the same password again.", "error"); return; }
    const submitBtn = event.target.querySelector('button[type="submit"]');
    submitBtn.disabled = true;
    try {
      await updatePassword(password);
      setStatus("Password updated. You are logged in.", "ok");
      location.hash = "#/account";
    } catch (err) {
      setStatus(err.message, "error");
    } finally {
      submitBtn.disabled = false;
    }
  }
  window.scrollTo(0, 0);
}
