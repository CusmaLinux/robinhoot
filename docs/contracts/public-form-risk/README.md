# reCAPTCHA contract for UI #75

When the API is configured with `RECAPTCHA_MODE=enforce`, send an opaque `recaptchaToken` in the existing JSON or Socket.IO payload. Generate a fresh token for each explicit attempt using the environment's website key. Tokens expire after two minutes and can be assessed once.

| Operation | Transport | Action |
| --- | --- | --- |
| Teacher sign-in and interactive reauthentication | `POST /auth/login` | `teacher_login` |
| Teacher registration and verification resend | `POST /auth/register` and `POST /auth/register/resend` | `teacher_register` |
| PIN-based admission | Socket.IO `lobby.join` | `room_join` |

For admission, send `{ pin, nickname, requestId, recaptchaToken }`. To recover after an uncertain acknowledgement on the same connection, retain the PIN, nickname and request ID and obtain a fresh token. Once the guest credential is available, use the existing `session.restore` contract. Keep the existing optional `rememberMe` boolean on interactive login. Silent refresh through `POST /auth/refresh` uses the existing renewal cookie.

HTTP errors expose `code` and `message`. Socket.IO sends `{ ok: false, error: { code, message } }` in the acknowledgement.

| Code | HTTP | Message |
| --- | --- | --- |
| `RECAPTCHA_REQUIRED` | 400 | No se pudo iniciar la verificación de seguridad. Vuelve a intentarlo. |
| `RECAPTCHA_REJECTED` | 403 | No pudimos verificar tu solicitud. Vuelve a intentarlo. |
| `RECAPTCHA_UNAVAILABLE` | 503 | La verificación de seguridad no está disponible en este momento. Inténtalo más tarde. |

Preserve non-secret form values on failure and allow explicit retry with a fresh token. After an uncertain registration outcome, follow the [teacher email verification contract](../teacher-email-verification.md). If the script fails to load or issue a token, show a local error and let the user retry.

Only the website key is public. See [Google Cloud setup](google-cloud-setup.md).

The default `off` mode allows existing clients during the coordinated rollout. Check the live deployment configuration before expecting enforcement.
