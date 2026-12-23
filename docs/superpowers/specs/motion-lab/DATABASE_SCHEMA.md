# Motion Lab — Data model

> Written in Phase 2, built FIRST in Phase 5 (data before UI). Every table states who can read and
> write each row. A table with user data and no access rule is a ship blocker.

## Entities
| Table | Purpose | Owner column | Read | Write |
|---|---|---|---|---|
| {{users / profiles}} | {{…}} | id | self, admin | self |
| {{…}} | {{…}} | user_id | owner | owner |

## Columns
### {{table}}
| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| id | {{uuid}} | no | {{gen}} | |
| created_at | timestamptz | no | now() | newest first in every list |

## Access rules (RLS or server checks)
- {{table}}: {{policy in words + the SQL / middleware that enforces it}}

## Seed data
{{the plausible records the first screen shows — real-looking, never "Item 1"}}

## Migrations
{{file names, in order}}
