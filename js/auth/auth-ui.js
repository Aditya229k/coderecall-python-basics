/* Sign up, log in, and account screens. */

import {
  consumeReturnHash,
  displayName,
  isAuthConfigured,
  isLoggedIn,
  sendEmailOtp,
  signInWithGoogle,
  signOut,
  verifyEmailOtp,
  getUser,
} from "./auth-service.js";
import { loadProfile } from "../db/profile-store.js";

function esc(text) {
  return String(text ?? "")
    .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function isGmail(email) {
  return /^[^\s@]+@gmail\.com$/i.test(email.trim());
}

function googleButton() {
  return `
    <button type="button" class="btn btn-google" id="google-btn">
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
        <path fill="#EA4335" d="M12 10.2v3.6h5.1c-.2 1.2-1.5 3.6-5.1 3.6-3.1 0-5.6-2.5-5.6-5.6S8.9 6.2 12 6.2c1.8 0 3 .7 3.7 1.4l2.5-2.4C16.7 3.7 14.6 2.8 12 2.8 6.9 2.8 2.8 6.9 2.8 12S6.9 21.2 12 21.2c5.2 0 8.6-3.6 8.6-8.7 0-.6 0-1-.1-1.5H12z"/>
        <path fill="#34A853" d="M3.9 7.4l3 2.2C7.7 7.6 9.7 6.2 12 6.2c1.8 0 3 .7 3.7 1.4l2.5-2.4C16.7 3.7 14.6 2.8 12 2.8 8.3 2.8 5.1 4.9 3.9 7.4z"/>
        <path fill="#4A90E2" d="M12 21.2c2.5 0 4.6-.8 6.1-2.3l-2.9-2.3c-.8.6-1.9 1-3.2 1-3.5 0-4.8-2.4-5.1-3.6l-3 2.3C5.1 19.1 8.3 21.2 12 21.2z"/>
        <path fill="#FBBC05" d="M6.9 14c-.2-.6-.3-1.3-.3-2s.1-1.4.3-2L3.9 7.4C3.3 8.8 2.8 10.3 2.8 12s.4 3.2 1.1 4.6L6.9 14z"/>
      </svg>
      Continue with Google
    </button>`;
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
  location.hash = consumeReturnHash();
}

function bindAuthForm(mode) {
  const isSignup = mode === "signup";
  const createUser = isSignup;
  const status = document.getElementById("auth-status");
  const otpPanel = document.getElementById("otp-panel");
  let pending = null;
  let cooldown = 0;
  let cooldownTimer = null;

  function setStatus(message, kind) {
    status.textContent = message || "";
    status.className = "auth-status" + (kind ? " " + kind : "");
  }

  function startCooldown() {
    cooldown = 60;
    const resend = document.getElementById("resend-otp");
    const tick = () => {
      if (!resend) return;
      if (cooldown <= 0) {
        resend.disabled = false;
        resend.textContent = "Resend code";
        return;
      }
      resend.disabled = true;
      resend.textContent = `Resend in ${cooldown}s`;
      cooldown -= 1;
      cooldownTimer = setTimeout(tick, 1000);
    };
    clearTimeout(cooldownTimer);
    tick();
  }

  function showOtp(targetLabel) {
    otpPanel.hidden = false;
    document.getElementById("otp-target").textContent = targetLabel;
    document.getElementById("otp-code").focus();
    startCooldown();
  }

  document.getElementById("google-btn").addEventListener("click", async () => {
    setStatus("Redirecting to Google…");
    try {
      await signInWithGoogle();
    } catch (err) {
      setStatus(err.message, "error");
    }
  });

  document.getElementById("email-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const email = document.getElementById("gmail").value.trim().toLowerCase();
    if (!isGmail(email)) {
      setStatus("Enter a valid Gmail address, for example name@gmail.com.", "error");
      return;
    }
    setStatus("Sending a code to your Gmail…");
    try {
      await sendEmailOtp(email, { createUser });
      pending = { value: email };
      showOtp(email);
      setStatus("Check your Gmail for the 6-digit code and enter it below.", "ok");
    } catch (err) {
      setStatus(err.message, "error");
    }
  });

  document.getElementById("otp-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!pending) return;
    const token = document.getElementById("otp-code").value.trim();
    if (!/^\d{6,8}$/.test(token)) {
      setStatus("Enter the 6-digit code from your Gmail.", "error");
      return;
    }
    setStatus("Verifying code…");
    try {
      await verifyEmailOtp(pending.value, token);
      setStatus("Signed in.", "ok");
      afterAuthSuccess();
    } catch (err) {
      setStatus(err.message, "error");
    }
  });

  document.getElementById("resend-otp").addEventListener("click", async () => {
    if (!pending) return;
    setStatus("Sending a new code…");
    try {
      await sendEmailOtp(pending.value, { createUser });
      startCooldown();
      setStatus("A new code is on the way.", "ok");
    } catch (err) {
      setStatus(err.message, "error");
    }
  });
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
        ${isSignup ? "" : `<p class="muted">Use the same Google account or Gmail you signed up with.</p>`}
        ${setupNotice()}
        ${googleButton()}
        <div class="auth-divider"><span>or use Gmail</span></div>
        <form id="email-form" class="auth-form">
          <label class="field-label" for="gmail">Gmail</label>
          <input id="gmail" class="auth-input" type="email" autocomplete="email"
            placeholder="you@gmail.com" required />
          <button class="btn" type="submit">${isSignup ? "Sign up with Gmail OTP" : "Log in with Gmail OTP"}</button>
        </form>
        <div id="otp-panel" class="otp-panel" hidden>
          <form id="otp-form" class="auth-form">
            <label class="field-label" for="otp-code">Enter OTP sent to <span id="otp-target"></span></label>
            <input id="otp-code" class="auth-input otp-input" inputmode="numeric"
              autocomplete="one-time-code" maxlength="8" placeholder="6-digit code" />
            <div class="actions">
              <button class="btn btn-green" type="submit">Verify and continue</button>
              <button class="btn btn-ghost" type="button" id="resend-otp">Resend code</button>
            </div>
          </form>
        </div>
        <p id="auth-status" class="auth-status"></p>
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
  app.innerHTML = `
    <section class="auth-wrap">
      <div class="auth-card">
        <p class="auth-kicker">Your account</p>
        <h1>${esc(displayName(user))}</h1>
        <dl class="account-list">
          <div><dt>Gmail</dt><dd>${esc(profile?.email || user.email || "Not added")}</dd></div>
          <div><dt>Signed in with</dt><dd>${esc(user.app_metadata?.provider || "email")}</dd></div>
        </dl>
        <p class="muted">Your solved questions and confidence stay with this account.
          Next time, log in with Google or Gmail OTP.</p>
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
