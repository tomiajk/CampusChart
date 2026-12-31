# Disposable staging objects

[Bootstrap SQL](../../infrastructure/demo.sql) runs after the immutable
application migrations. It owns two tables outside the shared migration
ledger. No production deployment needs this schema.

| Relation | Key | Data and lifetime |
| --- | --- | --- |
| cc_demo.seed | version (integer) | One committed marker per fixture revision. The insert and synthetic data share a transaction. |
| cc_demo.object | path (text) | Private bytea content addressed by profile or music object keys. At most 5 MiB each and 128 MiB total, enforced by a serialized trigger. |

```mermaid
erDiagram
    DEMO_SEED {
        int version PK
    }
    DEMO_OBJECT {
        text path PK
        bytea content
    }
```

There are no foreign keys on these tables. The existing media lifecycle
resolves keys and removes objects. The API has object access, the worker
can read and delete, and neither can change the seed marker. The bootstrap
owner inserts three fictional artists and releases, one campus and two
example editions through the application tables. No production rules or
provider metrics are changed. Destroy all demo data with its disposable
cluster. Never restore it into a production database.
