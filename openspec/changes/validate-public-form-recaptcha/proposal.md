## Why

Teacher sign-in, account registration, and PIN-based room admission accept unauthenticated requests. A server-verified reCAPTCHA score adds an abuse signal before these operations can create an account or session.

## What Changes

- **BREAKING** Require a fresh `recaptchaToken` in the JSON body of `POST /auth/login` and `POST /auth/register` and in the Socket.IO `lobby.join` payload when protection is enabled.
- Publish the [UI contract](../../../docs/contracts/public-form-risk/README.md) for [UI #75](https://github.com/CusmaLinux/robinhoot-ui/issues/75).
- Use the existing Robinhoot Google Cloud project identified in the [setup guide](../../../docs/contracts/public-form-risk/google-cloud-setup.md) and document verification, quotas and classroom checks.

## Capabilities

### New Capabilities

- `public-form-risk-verification` covers assessment validation and failure policy shared by authentication and room admission.

### Modified Capabilities

- `user-auth` adds the assessment prerequisite to login and registration.
- `game-lobby` adds the assessment prerequisite to PIN admission and preserves the join request identity.

## Impact

[API #97](https://github.com/CusmaLinux/robinhoot/issues/97) owns REST and Socket.IO verification. The UI maintainer owns token generation and recovery. The Google Cloud operator manages quotas and keys. Reuse configured browser origins, strict input boundaries and the admission limiter. Preserve the merged [API #93](https://github.com/CusmaLinux/robinhoot/issues/93) session contract. Review [API #96](https://github.com/CusmaLinux/robinhoot/issues/96) before joint release.

## Rollback

Verify the protected UI and API together in an authorized environment before public rollout. To roll back production, restore the compatible UI and API together. While enforcement is active, surface provider errors and block protected operations.
