# Authorisation matrix

Generated from `src/server/permissions/policy.ts` (`ROLE_PERMISSIONS`). Regenerate rather than hand-edit if roles change.

Roles grant **capabilities**. What content a person sees is decided separately by classification, matter participation (with optional expiry), explicit document grants, and authorship. A permission never overrides a classification rule.

## Role permissions

| Permission | Owner | Admin | Legal admin | Lawyer | Legal ops | Member | Viewer | Ext. counsel |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| `org.manage` | ● | ● |  |  |  |  |  |  |
| `members.read` | ● | ● | ● | ● | ● |  |  |  |
| `members.manage` | ● | ● |  |  |  |  |  |  |
| `company.read` | ● | ● | ● | ● | ● | ● | ● |  |
| `company.manage` | ● | ● | ● |  |  |  |  |  |
| `entities.read` | ● | ● | ● | ● | ● | ● | ● |  |
| `entities.manage` | ● | ● | ● | ● | ● |  |  |  |
| `jurisdictions.read` | ● | ● | ● | ● | ● | ● | ● |  |
| `playbooks.read` | ● | ● | ● | ● | ● | ● |  |  |
| `playbooks.edit` |  |  | ● | ● |  |  |  |  |
| `playbooks.activate` |  |  | ● |  |  |  |  |  |
| `policies.read` | ● | ● | ● | ● | ● |  |  |  |
| `policies.edit` | ● |  | ● |  |  |  |  |  |
| `policies.activate` | ● |  | ● |  |  |  |  |  |
| `approvals.request` | ● |  | ● | ● | ● | ● |  |  |
| `approvals.read` | ● | ● | ● | ● | ● | ● | ● | ● |
| `memory.read` | ● | ● | ● | ● | ● | ● |  |  |
| `memory.write` | ● |  | ● | ● | ● |  |  |  |
| `memory.verify` | ● |  | ● | ● |  |  |  |  |
| `matters.read` | ● | ● | ● | ● | ● | ● | ● | ● |
| `matters.create` | ● |  | ● | ● | ● | ● |  |  |
| `documents.read` | ● | ● | ● | ● | ● | ● | ● | ● |
| `documents.upload` | ● |  | ● | ● | ● | ● |  | ● |
| `documents.hold` |  |  | ● |  |  |  |  |  |
| `obligations.read` | ● | ● | ● | ● | ● | ● | ● |  |
| `obligations.manage` | ● |  | ● | ● | ● |  |  |  |
| `vyra.use` | ● |  | ● | ● | ● | ● |  |  |
| `reviews.run` |  |  | ● | ● | ● |  |  |  |
| `reviews.decide` |  |  | ● | ● |  |  |  |  |
| `spend.read` | ● |  | ● | ● | ● |  |  |  |
| `spend.manage` |  |  | ● |  | ● |  |  |  |
| `audit.read` | ● | ● | ● |  |  |  |  |  |

### Content visibility without participation, grant or authorship

| Classification | Owner | Admin | Legal admin | Lawyer | Legal ops | Member | Viewer | Ext. counsel |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| PUBLIC | ● | ● | ● | ● | ● | ● | ● |  |
| INTERNAL | ● | ● | ● | ● | ● | ● | ● |  |
| CONFIDENTIAL |  |  | ● | ● |  |  |  |  |
| RESTRICTED |  |  |  |  |  |  |  |  |


Participants, grantees and creators can additionally read the specific matters or documents they participate in, were granted or created, until any expiry.

## Additional rules

| Rule | Where enforced |
| --- | --- |
| Editing a matter needs LEAD or CONTRIBUTOR participation (never implied by role) | `canEditMatter`, domain |
| Managing matter participants needs LEAD participation | `canManageMatterParticipants` |
| External counsel need an access expiry and only see matters/documents shared with them | `addParticipant`, `grantAccess`, `access-sql.ts` |
| Only an OWNER can grant or remove the OWNER role; the last owner cannot be removed or demoted | `canAssignRole`, `changeMemberRole`, `revokeMembership` |
| A requester can never decide their own approval; decisions must satisfy an open rule | `resolveApprovers`, `decide` |
| A knowledge record must be verified by someone other than its author | `verifyMemory` |
| VYRA history is visible only to the user who asked | `listExecutions`, `getExecution` |
| Only obligation managers can waive; owners or managers can complete | `closeObligation` |
| Extraction and reprocessing need edit rights on the document; passages are visible only with the document | `extractVersion`, `searchPassages` |
| A contract review is visible to whoever can read the document; sign-off needs every finding decided | `getReview`, `signOffReview` |
| A delegate may decide for the delegator only within an active window, never for the requester, one decision per authority | `decide`, `authorities` |
| An invoice cannot be reviewed by the person who recorded it; invoices on unreadable matters are hidden | `reviewInvoice`, `getSpend`, DB CHECK |
| Governance records linked to an unreadable document hide the document | `getGovernance` |
| Search returns only rows each module's access predicate allows | `searchAll` |
