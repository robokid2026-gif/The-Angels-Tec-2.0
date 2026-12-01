# Firestore Security Specification (`The Angels Tec`)

## Data Invariants
1. **Identity & Ownership**: Every user document, private PII record, thread, message, and slide deck belongs strictly to the authenticated user whose `request.auth.uid` matches `{userId}` and the document's `userId` field.
2. **PII Isolation**: User email is stored exclusively in `/users/{userId}/private/{docId}` and readable/writable only by `isOwner(userId)`.
3. **Master Gate Relational Integrity**: A chat message at `/users/{userId}/threads/{threadId}/messages/{messageId}` can only be read or created when the parent thread `/users/{userId}/threads/{threadId}` exists.
4. **Immutable Fields & Temporal Integrity**: `userId`, `id`, `threadId`, and `createdAt` cannot be modified after creation. `createdAt` and `updatedAt` must equal `request.time` on write.
5. **No Shadow Fields or Oversized Payloads**: All writes strictly enforce `hasAll` + `hasOnly` on creation, `affectedKeys().hasOnly(...)` on update, and `.size()` caps on every string and ID.

## Dirty Dozen Adversarial Payloads (Must All Return `PERMISSION_DENIED`)
1. **Unauthenticated Write**: Create `/users/u1/threads/t1` with `auth = null`.
2. **Unverified Email Write**: Create `/users/u1/threads/t1` where `auth.uid = 'u1'` and `auth.token.email_verified = false`.
3. **Identity Spoofing**: User `u1` writes `/users/u2/threads/t1` or sets `userId: 'u2'` inside `/users/u1/threads/t1`.
4. **Ghost / Shadow Field**: Create `/users/u1` with extra `isAdmin: true` or `role: 'superadmin'`.
5. **Value Poisoning**: Update `/users/u1/threads/t1` setting `title: 12345` or 500-char string.
6. **ID Poisoning**: Write `/users/u1/threads/bad$id..slash` with invalid ID characters or length > 128.
7. **Orphaned Subcollection Write**: Create `/users/u1/threads/nonexistent/messages/m1` without parent thread.
8. **Immutable Field Mutation**: Update `/users/u1/threads/t1` attempting to alter `createdAt` or `userId`.
9. **Spoofed Client Timestamp**: Create `/users/u1/threads/t1` with backdated `createdAt` != `request.time`.
10. **PII Blanket Read**: User `u1` calls `get` on `/users/u2/private/info`.
11. **Query Scraping (`list`)**: User `u1` lists `/users/u2/threads` or `/users`.
12. **Message Role Escalation / Invalid Enum**: Create `/users/u1/threads/t1/messages/m1` with `role: 'system'` instead of `user` | `assistant`.
