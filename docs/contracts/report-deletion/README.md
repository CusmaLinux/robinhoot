# Owned saved report deletion

[API issue #94](https://github.com/CusmaLinux/robinhoot/issues/94) provides the API contract for [UI issue #54](https://github.com/CusmaLinux/robinhoot-ui/issues/54). Report IDs are room UUIDs. See the [report history contract](../report-history.md) for list and detail reads.

## HTTP contract

Send `DELETE /reports/:id` with `Authorization: Bearer <account access token>`. The API derives ownership from the token and ignores client-supplied owner data. Admins can delete their own reports under the same rules.

| Status | Meaning |
| --- | --- |
| `204 No Content` | The account's saved document was removed. The response body is empty. |
| `400 Bad Request` | The report ID is malformed. |
| `401 Unauthorized` | The account token is missing, invalid, expired or revoked. A guest credential also returns 401. |
| `404 Not Found` | The report is missing, belongs to another account or has already been deleted. Each returns the same body. |

```json
{ "statusCode": 404, "code": "REPORT_NOT_FOUND", "message": "Report not found" }
```

One request can remove the document. Repeated or concurrent requests after that removal return 404 and leave history unchanged. If the response is lost or times out, keep the same report ID and refresh its detail or the account's list. An authenticated 404 or absence from a fresh list establishes that the report is unavailable to the account. Only a 204 confirms that the request performed the deletion. If a fresh read still includes the report, allow the teacher to retry.

## Scope of deletion

The saved question snapshot, standings and counts are removed from PostgreSQL history with no application restore path. PostgreSQL retains the room and owner UUIDs indefinitely to prevent another finish write from recreating the entry. Existing backups keep their configured retention. The source quiz, other reports and active rooms are unaffected.

The existing [finished session window](../session-availability.md) still applies. Connected or reconnecting participants can see live results during that window. If the original save succeeded but its acknowledgement was lost, a retry can finish using the same live snapshot without restoring history.

## UI handoff

Describe permanent removal from saved history in the confirmation. After 204, remove the entry from cached list and detail and prevent older responses from restoring it. Use fresh authenticated reads after an uncertain response and distinguish unavailable history from confirmed deletion.

Apply the included database migration before deploying the endpoint. Once a deletion has occurred, a rollback to a version requiring non-null report documents needs a separate compatible rollback plan.
