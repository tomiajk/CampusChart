# M11 · Discovery architecture

```mermaid
flowchart LR
    Browser[API client] --> Public[Search and Explore]
    Public --> Documents[Live public documents]
    Documents --> Profiles[M02 public artists]
    Documents --> Schools[M03 active institutions and membership]
    Documents --> Music[M05 catalogue and managed terms]
    Public --> Official[M09 latest authorized editions]
    Browser --> Identity[M01 session guard]
    Identity --> Controls[M07 preferences and search history]
    Identity --> Private[M11 recommendations and following]
    Private --> Documents
    Private --> Controls
    Private --> Official
    Identity --> Picks[M11 editorial approval]
    Picks --> Documents
    Worker --> Cleanup[Selection and dismissal expiry]
```

```mermaid
sequenceDiagram
    actor Client
    participant API as Go API
    participant DB as PostgreSQL
    Client->>API: GET search or suggestions
    API->>API: Validate filters and cursor binding
    API->>DB: Read live public records and rank matches
    DB-->>API: Page plus one lookahead row
    API-->>Client: Results and optional next cursor
    opt Signed-in user submits or opens a query
        Client->>API: POST me/searches
        API->>DB: Lock account and verify preferences
        alt Enabled and eligible
            API->>DB: Insert history, deduplicate and trim to five
        end
        API-->>Client: 204
    end
    opt Selection of a public entity
        Client->>API: POST me/search-selections
        API->>DB: Check visibility and upsert actor and entity
    end
```

Explore reads sections in one statement. Official positions remain unchanged when a card is restricted. Current directories reflect transfers while prior edition membership stays frozen. Private feeds never write scoring events. Public and private paths use no-store. Guest session history, navigation and card rendering are future Next.js work.
