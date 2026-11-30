import React, { useState } from 'react';
import { Mail, Lock, Eye, EyeOff } from 'lucide-react';

export default function LoginScreen({ onLogin }) {
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);

    const submit = async (e) => {
        e.preventDefault();
        if (busy) return;
        setBusy(true);
        setError('');
        const message = await onLogin(email.trim(), password);
        if (message) setError(message);
        setBusy(false);
    };

    return (
        <main className="auth-page">
            <div className="auth-card">
                <div className="auth-logo">SNIP<span>&</span>DONE</div>
                <h1>Agent Login</h1>
                <p>Access your templates</p>

                <form className="auth-form" onSubmit={submit}>
                    <div className="field">
                        <label htmlFor="login-email"><Mail size={14} aria-hidden="true" /> Email address</label>
                        <input
                            id="login-email" type="email" autoComplete="username" required
                            value={email} onChange={(e) => setEmail(e.target.value)}
                            aria-describedby={error ? 'login-error' : undefined}
                        />
                    </div>

                    <div className="field">
                        <label htmlFor="login-password"><Lock size={14} aria-hidden="true" /> Password</label>
                        <div className="password-wrapper">
                            <input
                                id="login-password" type={showPassword ? 'text' : 'password'}
                                autoComplete="current-password" required
                                value={password} onChange={(e) => setPassword(e.target.value)}
                                aria-describedby={error ? 'login-error' : undefined}
                            />
                            <button
                                type="button" className="eye-btn"
                                onClick={() => setShowPassword((v) => !v)}
                                aria-label={showPassword ? 'Hide password' : 'Show password'}
                                aria-pressed={showPassword}
                            >
                                {showPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
                            </button>
                        </div>
                    </div>

                    {error && <p id="login-error" className="auth-error" role="alert">{error}</p>}

                    <button type="submit" className="primary-btn" disabled={busy}>
                        {busy ? 'Signing in...' : 'Sign In'}
                    </button>
                </form>
            </div>
        </main>
    );
}
