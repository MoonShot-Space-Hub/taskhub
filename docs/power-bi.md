# Reports in Power BI (read-only)

The database has a `reporting` schema with ready-made, read-only views. They contain no emails,
no message text and no hidden accounts.

| View                     | One row per                                                                 |
| ------------------------ | --------------------------------------------------------------------------- |
| `reporting.teams`        | team                                                                        |
| `reporting.people`       | person (name, team, access level, active, last seen)                        |
| `reporting.tasks`        | task (status, priority, due date, owner, given by, done on time?, overdue?) |
| `reporting.task_changes` | change to a task (who, when, old → new)                                     |
| `reporting.approvals`    | "need more time" or "ask another team" request                              |
| `reporting.ai_usage`     | month × feature × person: AI runs, tokens and cost                          |

## Create a read-only login (once, production project, with the owner's OK)

In Supabase → **SQL Editor**, run (choose your own strong password):

```sql
create role powerbi_reader with login password 'CHOOSE-A-STRONG-PASSWORD';
grant usage on schema reporting to powerbi_reader;
grant select on all tables in schema reporting to powerbi_reader;
alter default privileges in schema reporting grant select on tables to powerbi_reader;
```

This login can only read the `reporting` views. It cannot see or change anything else.

## Connect Power BI

1. Power BI Desktop → **Get data → PostgreSQL database**.
2. Server: from Supabase → **Connect → Session pooler**, the host and port (for example
   `aws-0-ap-south-1.pooler.supabase.com:5432`). Database: `postgres`.
3. Username: `powerbi_reader.<project-ref>` (the pooler needs the project ref after a dot).
   Password: the one you chose.
4. Pick the `reporting` views.
