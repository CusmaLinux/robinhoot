# Google Cloud setup for Robinhoot reCAPTCHA

## Existing Robinhoot project

Use the existing Google Cloud project with ID `robinhoot`. Sign in to the Cloud console with the dedicated project account, `cusmalinux.robinhoot@gmail.com`, and verify the selected project ID before enabling the API or creating a key. Where maintainers need access, grant roles to their individual accounts through **IAM & Admin → IAM**. These are the reCAPTCHA administration details. The verification email sender is tracked in [API #96](https://github.com/CusmaLinux/robinhoot/issues/96). [Google Cloud project selector](https://console.cloud.google.com/home/dashboard?project=robinhoot) · [IAM access](https://docs.cloud.google.com/iam/docs/granting-changing-revoking-access)

## When local browser testing is ready

1. Enable the [reCAPTCHA Enterprise API](https://console.cloud.google.com/apis/library/recaptchaenterprise.googleapis.com?project=robinhoot) in project `robinhoot`.
2. In [Google Cloud Fraud Defense](https://console.cloud.google.com/security/recaptcha?project=robinhoot), open **Keys → Create key** and create a score-based **Web** key. Set its domain to `localhost` and keep domain verification enabled. Use `http://localhost:5173` for the frontend. If a staging deployment is available, create a separate key for its stable frontend hostname. Test-only fixed scores can exercise accepted and rejected attempts. Use an ordinary development key to observe real scores. [Website key setup](https://docs.cloud.google.com/recaptcha/docs/create-key-website)
3. Under **APIs & Services → Credentials**, create a separate server API key restricted to the reCAPTCHA Enterprise API. Apply an IP restriction if the runtime has stable outbound IP addresses. Use the runtime settings below in the API’s ignored local configuration. Only the matching website key goes in the browser. [API key management](https://docs.cloud.google.com/docs/authentication/api-keys) · [Assessment authentication](https://docs.cloud.google.com/recaptcha/docs/create-assessment-website)
4. When the [UI #75](https://github.com/CusmaLinux/robinhoot-ui/issues/75) browser integration is ready, smoke-test sign-in, registration and room admission against Google. Use simulated provider responses for timeout, invalid assessments and quota exhaustion.

## API runtime settings

| Variable | Value |
| --- | --- |
| `RECAPTCHA_MODE` | Set to `enforce` in the coordinated test or production environment. Defaults to `off` during rollout. |
| `RECAPTCHA_PROJECT_ID` | `robinhoot` |
| `RECAPTCHA_SITE_KEY` | The environment’s public website key |
| `RECAPTCHA_API_KEY` | The restricted server credential, stored in the API’s secret configuration |
| `CORS_ORIGIN` | The exact allowed UI origin, such as `http://localhost:5173` for local testing |
| `RECAPTCHA_MIN_SCORE_TEACHER_LOGIN`, `RECAPTCHA_MIN_SCORE_TEACHER_REGISTER`, `RECAPTCHA_MIN_SCORE_ROOM_JOIN` | Optional thresholds from 0 to 1. Each defaults to 0.5. |

The API validates its configuration at startup when enforcement is enabled. It returns a recoverable error when Google times out, is unavailable, or rejects requests because the quota is exhausted. Consult the [API contract](README.md) for messages and retries.

## Before an authorized production rollout

Create a separate ordinary score-based key for `robinhoot-ui.pages.dev` in project `robinhoot`. Enter the bare hostname in Google and the full origin `https://robinhoot-ui.pages.dev` in the API. Put the public site key in Cloudflare Pages and the production server credential in Render's secret environment. Set the API project ID to `robinhoot` with the matching production site key.

Check assessment usage before enabling enforcement. Google documents a 10,000-assessment monthly free allowance and quota errors above the relevant allowance without billing. Check the applicable project or organization usage and agree on billing before relying on additional capacity. Monitor quota and availability during a classroom rehearsal. [Billing and free allowance](https://docs.cloud.google.com/recaptcha/docs/billing-information)
