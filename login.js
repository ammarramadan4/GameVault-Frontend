const PASSWORD_REGEX = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&.#_-])[A-Za-z\d@$!%*?&.#_-]{8,64}$/;
let pendingUsername = '';

const loginForm = document.getElementById('login-form');
const twofaForm = document.getElementById('twofa-form');
const forgotScreen = document.getElementById('forgot-screen');
const signupFooter = document.getElementById('signup-footer');
const authMsg = document.getElementById('auth-msg');

function showMessage(text, isError = true) {
  authMsg.textContent = text;
  authMsg.style.display = text ? 'block' : 'none';
  authMsg.style.background = isError ? 'rgba(239, 68, 68, 0.15)' : 'rgba(34, 197, 94, 0.15)';
  authMsg.style.color = isError ? '#fca5a5' : '#86efac';
  authMsg.style.border = isError ? '1px solid rgba(239, 68, 68, 0.4)' : '1px solid rgba(34, 197, 94, 0.4)';
}

function showScreen(screen) {
  loginForm.style.display = screen === 'login' ? 'block' : 'none';
  twofaForm.style.display = screen === 'twofa' ? 'block' : 'none';
  forgotScreen.style.display = screen === 'forgot' ? 'block' : 'none';
  signupFooter.style.display = screen === 'login' ? 'block' : 'none';
  showMessage('');
}

document.getElementById('show-forgot-link').addEventListener('click', (e) => {
  e.preventDefault();
  document.getElementById('forgot-reset-form').style.display = 'none';
  showScreen('forgot');
});

document.querySelectorAll('.back-to-login').forEach(link => {
  link.addEventListener('click', (e) => {
    e.preventDefault();
    showScreen('login');
  });
});

// Step 1: Sign-In -> Dispatches 2FA Email
loginForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = document.getElementById('login-btn');
  btn.disabled = true;
  btn.textContent = 'Sending 2FA Code...';

  try {
    const username = document.getElementById('username').value.trim();
    const password = document.getElementById('password').value;
    const res = await fetch('/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    });
    const data = await res.json();
    if (!res.ok || !data.requires2FA) {
      showMessage(data.error || 'Invalid credentials');
      return;
    }

    pendingUsername = data.username;
    showScreen('twofa');
    document.getElementById('twofa-subtitle').textContent =
      `A 6-digit verification code was sent to the email registered to ${data.username}.`;
    document.getElementById('twofa-code').focus();
  } catch (err) {
    showMessage('Network error reaching authentication server.');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Log In';
  }
});

// Step 2: Verify 6-Digit Email 2FA Code
twofaForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = document.getElementById('twofa-btn');
  btn.disabled = true;
  btn.textContent = 'Verifying...';

  try {
    const code = document.getElementById('twofa-code').value.trim();
    const res = await fetch('/api/verify-2fa', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: pendingUsername, code })
    });
    const vData = await res.json();
    if (vData.success) {
      localStorage.setItem('gv_userId', vData.userId);
      localStorage.setItem('gv_username', vData.username);
      window.location.href = 'index.html';
    } else {
      showMessage(vData.error || 'Invalid or expired 2FA code');
    }
  } finally {
    btn.disabled = false;
    btn.textContent = 'Verify & Sign In';
  }
});

// Forgot Password Step 1: Request Email Reset Code
document.getElementById('forgot-request-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = document.getElementById('send-reset-btn');
  btn.disabled = true;
  btn.textContent = 'Sending Code...';

  try {
    const email = document.getElementById('forgot-email').value.trim();
    const res = await fetch('/api/forgot-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email })
    });
    const data = await res.json();
    if (!res.ok) {
      showMessage(data.error || 'Could not send reset code.');
      return;
    }
    document.getElementById('forgot-reset-form').style.display = 'block';
    showMessage(data.message || 'Reset code sent! Check your inbox.', false);
  } finally {
    btn.disabled = false;
    btn.textContent = 'Send Reset Code';
  }
});

// Forgot Password Step 2: Verify Code + Regex Check + Update Password
document.getElementById('forgot-reset-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const newPassword = document.getElementById('reset-new-password').value;
  if (!PASSWORD_REGEX.test(newPassword)) {
    showMessage('Password must be 8–64 chars with uppercase, lowercase, number, and symbol (@$!%*?&.#_-).');
    return;
  }

  const btn = document.getElementById('confirm-reset-btn');
  btn.disabled = true;
  btn.textContent = 'Updating...';

  try {
    const res = await fetch('/api/reset-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: document.getElementById('forgot-email').value.trim(),
        code: document.getElementById('reset-code').value.trim(),
        newPassword
      })
    });
    const data = await res.json();
    if (!res.ok) {
      showMessage(data.error || 'Failed to reset password.');
      return;
    }
    showScreen('login');
    showMessage(data.message || 'Password updated! You may now sign in.', false);
  } finally {
    btn.disabled = false;
    btn.textContent = 'Update Password';
  }
});
