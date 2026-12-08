const USERNAME_REGEX = /^[a-zA-Z0-9_]{3,20}$/;
const PASSWORD_REGEX = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&.#_-])[A-Za-z\d@$!%*?&.#_-]{8,64}$/;

const regMsg = document.getElementById('reg-msg');
function showRegError(text) {
  regMsg.textContent = text;
  regMsg.style.display = 'block';
  regMsg.style.background = 'rgba(239, 68, 68, 0.15)';
  regMsg.style.color = '#fca5a5';
  regMsg.style.border = '1px solid rgba(239, 68, 68, 0.4)';
}

document.getElementById('register-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const email = document.getElementById('email').value.trim();
  const username = document.getElementById('reg-username').value.trim();
  const password = document.getElementById('reg-password').value;

  if (!USERNAME_REGEX.test(username)) {
    return showRegError('Username must be 3–20 characters using only letters, numbers, and underscores.');
  }
  if (!PASSWORD_REGEX.test(password)) {
    return showRegError('Password must be 8–64 chars with uppercase, lowercase, number, and symbol (@$!%*?&.#_-).');
  }

  const btn = document.getElementById('reg-btn');
  btn.disabled = true;
  btn.textContent = 'Creating Account...';

  try {
    const res = await fetch('/api/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, email, password })
    });
    const data = await res.json();
    if (data.success) {
      window.location.href = 'login.html';
    } else {
      showRegError(data.error || 'Registration failed');
    }
  } finally {
    btn.disabled = false;
    btn.textContent = 'Create Account';
  }
});
