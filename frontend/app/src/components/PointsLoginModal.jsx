import React, { useId, useState } from 'react';
import { initOtp, solanaWalletEnrollmentEnabled, usePointsAuth, verifyOtp } from '../lib/pointsAuth.js';
import { useLang } from '../lib/i18n.js';
import { Button, Input, Modal } from '../../points/src/ui/index.jsx';

const errors = {
  invalid_email: ['Ingresa un correo válido.', 'Enter a valid email address.'],
  invalid_code: ['Código incorrecto o expirado.', 'The code is incorrect or expired.'],
  rate_limited: ['Demasiados intentos. Espera un minuto.', 'Too many attempts. Wait a minute and try again.'],
  tournament_email_not_allowed: ['Este correo no tiene acceso al torneo.', 'This email does not have access to the tournament.'],
  tournament_otp_challenge_invalid: ['Solicita un código nuevo en este navegador.', 'Request a new code in this browser.'],
  tournament_login_unavailable: ['El acceso al torneo no está configurado.', 'Tournament sign-in is unavailable.'],
};

export default function PointsLoginModal({ onClose }) {
  const { refresh } = usePointsAuth();
  const english = useLang() === 'en';
  const copy = (es, en) => english ? en : es;
  const title = useId();
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [challenge, setChallenge] = useState(null);
  const [enrolling, setEnrolling] = useState(false);
  const [address, setAddress] = useState(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  function changeEmail() {
    setChallenge(null);
    setCode('');
    setError('');
  }

  async function submit(event) {
    event.preventDefault();
    setPending(true);
    setError('');
    const cleanEmail = email.trim().toLowerCase();
    try {
      if (!challenge) setChallenge(await initOtp(cleanEmail, enrolling));
      else {
        const result = await verifyOtp({ ...challenge, code, email: cleanEmail }, enrolling);
        if (enrolling) setAddress(result.solanaAddress);
        else {
          await refresh();
          onClose();
        }
      }
    } catch (issue) {
      const code = issue.code || issue.message;
      if (code === 'tournament_otp_challenge_invalid') changeEmail();
      setError(copy(...(errors[code] ?? ['Algo salió mal. Intenta de nuevo.', 'Something went wrong. Try again.'])));
    } finally {
      setPending(false);
    }
  }

  return <Modal aria-labelledby={title} onDismiss={() => { if (!pending) onClose(); }}>
    <h2 id={title}>{enrolling ? copy('Autorizar cartera de Solana', 'Approve Solana wallet') : copy('Iniciar sesión', 'Sign in')}</h2>
    {address ? <>
      <p>{copy('Dirección de Solana autorizada. Pronos puede habilitarla para el torneo.', 'Solana address approved. Pronos can enable it for the tournament.')}</p>
      <p style={{ overflowWrap: 'anywhere' }}>{address}</p>
      <Button variant="primary" onClick={onClose}>{copy('Listo', 'Done')}</Button>
    </> : <form onSubmit={submit} style={{ display: 'grid', gap: 12 }}>
      {challenge ? <label>{copy('Código de verificación', 'Verification code')}
        <Input autoFocus required autoComplete="one-time-code" inputMode="numeric" value={code}
          disabled={pending} onChange={event => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))} />
      </label> : <label>{copy('Correo electrónico', 'Email address')}
        <Input autoFocus required type="email" autoComplete="email" value={email} disabled={pending} onChange={event => setEmail(event.target.value)} />
      </label>}
      {error && <p role="alert">{error}</p>}
      <Button variant="primary" type="submit" disabled={pending || (challenge ? code.length !== 6 : !email.trim())}>
        {pending ? copy('Procesando…', 'Working…') : challenge ? copy('Verificar código', 'Verify code') : copy('Enviar código', 'Send code')}
      </Button>
      {challenge ? <Button disabled={pending} onClick={changeEmail}>{copy('Cambiar correo', 'Change email')}</Button>
        : solanaWalletEnrollmentEnabled && <Button disabled={pending} onClick={() => { setEnrolling(!enrolling); setError(''); }}>
          {enrolling ? copy('Volver a iniciar sesión', 'Return to sign-in') : copy('Autorizar cartera', 'Approve a wallet')}
        </Button>}
    </form>}
  </Modal>;
}
