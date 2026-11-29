# Multi-Agent Emergency Response System (Aegis System Architecture)

## System Overview
The Aegis Multi-Agent Emergency Response System is an autonomous, real-time crisis dispatch and resource allocation network. It connects citizens, field responders, hospital administrators, and emergency operators to a cluster of 5 cooperating software agents operating over a unified event-driven bus.

---

## 1. High-Level Monorepo Architecture

```mermaid
flowchart TD
    subgraph Clients["Multi-Client Layer"]
        CW["Citizen Web Portal\n(React + Tailwind + Leaflet)"]
        MA["Existing Mobile App\n(React Native / Expo)"]
        FM["Mobile App\n(Flutter)"]
        AP["Admin Command Portal\n(React + Tailwind)"]
        HD["Hospital Staff Dashboard\n(React Web)"]
    end

    subgraph Gateway["Backend & API Gateway Layer (:5000)"]
        REST["REST API Endpoints\n(/api/incidents, /api/auth, /api/beds)"]
        WSS["WebSocket Engine\n(Socket.IO Realtime Stream)"]
        BUS["Inter-Agent Event Bus\n(In-Memory / Redis Pub-Sub)"]
    end

    subgraph Agents["5 Autonomous Agent Core"]
        MCA["1. Master Coordinator Agent\n(Verification, Duplicate Check, Classifier)"]
        HA["2. Hospital Agent\n(Bed Inventory & Ambulance Routing)"]
        PA["3. Police Agent\n(Severity 1-5 Patrol/SWAT Dispatch)"]
        FA["4. Fire Agent\n(Pumper, Ladder & Hazmat Dispatch)"]
        DA["5. Disaster Agent\n(Mass Casualty, NDRF & Escalations)"]
    end

    subgraph Data["Persistence & Storage Layer"]
        DB[("PostgreSQL + PostGIS\n(Fallback: SQLite)")]
        LOGS[("Decision & Audit Trail\n(AgentLogs & AuditLogs)")]
    end

    CW -->|HTTPS / WSS| Gateway
    MA -->|HTTPS / WSS| Gateway
    FM -->|HTTPS / WSS| Gateway
    AP -->|HTTPS / WSS| Gateway
    HD -->|HTTPS / WSS| Gateway

    REST --> DB
    WSS <--> BUS
    BUS <--> MCA
    BUS <--> HA
    BUS <--> PA
    BUS <--> FA
    BUS <--> DA

    MCA --> LOGS
    HA --> LOGS
    PA --> LOGS
    FA --> LOGS
    DA --> LOGS
```

---

## 2. 5-Agent Inter-Communication & Coordination Flow

```mermaid
sequenceDiagram
    autonumber
    actor Citizen as Citizen / Reporter
    participant Master as Master Coordinator Agent
    participant Hospital as Hospital Agent
    participant Police as Police Agent
    participant Fire as Fire Agent
    participant Disaster as Disaster Agent
    participant Clients as Web & Mobile Clients

    Citizen->>Master: INCIDENT_CREATED (Location, Type, Severity 1-5, Description)
    Note over Master: Verify Genuineness (0-100 score)<br/>Check Duplicate Proximity (<300m)<br/>Classify Activated Agents
    
    alt Confidence < 50%
        Master->>Clients: Route to Manual Review Queue (Flagged Suspicious)
    else Confidence >= 50%
        Master->>Clients: INCIDENT_VERIFIED (Broadcast Live Map)
        
        par Parallel Agent Dispatch
            Master->>Hospital: RESOURCE_REQUEST (Bed Reservation, Ambulance ALS/BLS)
            Master->>Police: RESOURCE_REQUEST (Patrol / Rapid Response based on Severity)
            Master->>Fire: RESOURCE_REQUEST (Pumper, Ladder, or Hazmat by Incident Type)
            opt Severity >= 4 or Catastrophe
                Master->>Disaster: RESOURCE_REQUEST (NDRF Battalion, SDRF Teams, Shelter Evac)
            end
        end

        Hospital-->>Master: RESOURCE_ALLOCATED (Ambulance MEDIC-101 En Route, Hospital Bed Reserved)
        Police-->>Master: RESOURCE_ALLOCATED (Patrol-11 Dispatched)
        Fire-->>Master: RESOURCE_ALLOCATED (Tender-01 Dispatched)
        
        opt When Disaster Activated
            Disaster-->>Master: RESOURCE_ALLOCATED (NDRF Battalion 5 Deployed)
        end

        Master->>Clients: Live Status Stream (Vehicle Waypoints & ETA)
    end
```

---

## 3. Database Entity-Relationship Diagram (ERD)

```mermaid
erDiagram
    USERS ||--o{ AUDIT_LOGS : generates
    USERS ||--o{ BED_INVENTORY : updates
    HOSPITALS ||--o{ BED_INVENTORY : tracks
    HOSPITALS ||--o{ AMBULANCES : owns
    POLICE_STATIONS ||--o{ POLICE_UNITS : houses
    FIRE_STATIONS ||--o{ FIRE_TRUCKS : houses
    
    INCIDENTS ||--o{ ALLOCATIONS : receives
    INCIDENTS ||--o{ AGENT_LOGS : records
    
    ALLOCATIONS }o--|| AMBULANCES : assigns
    ALLOCATIONS }o--|| POLICE_UNITS : assigns
    ALLOCATIONS }o--|| FIRE_TRUCKS : assigns
    ALLOCATIONS }o--|| DISASTER_TEAMS : assigns

    INCIDENTS {
        uuid id PK
        string tracking_number UK
        string type
        int severity "1 to 5"
        decimal latitude
        decimal longitude
        string status
        decimal confidence_score "0 to 100"
        boolean is_duplicate
        timestamp created_at
    }

    HOSPITALS {
        uuid id PK
        string name
        string code UK
        decimal latitude
        decimal longitude
        int total_beds
        int available_beds
        int icu_available_beds
        int emergency_available_beds
        int trauma_level
    }

    BED_INVENTORY {
        uuid id PK
        uuid hospital_id FK
        int general_available
        int icu_available
        int emergency_available
        decimal occupancy_percentage
        timestamp recorded_at
    }

    AMBULANCES {
        uuid id PK
        string call_sign UK
        uuid hospital_id FK
        string type
        string status
        decimal latitude
        decimal longitude
    }

    POLICE_UNITS {
        uuid id PK
        string call_sign UK
        uuid station_id FK
        string type
        string status
        decimal latitude
        decimal longitude
    }

    FIRE_TRUCKS {
        uuid id PK
        string call_sign UK
        uuid station_id FK
        string type
        int water_capacity_liters
        string status
        decimal latitude
        decimal longitude
    }

    DISASTER_TEAMS {
        uuid id PK
        string team_code UK
        string team_type
        int member_count
        string status
        decimal base_latitude
        decimal base_longitude
    }

    ALLOCATIONS {
        uuid id PK
        uuid incident_id FK
        string resource_kind
        uuid resource_id
        string agent_role
        string status
        decimal distance_km
        int estimated_arrival_minutes
        jsonb route_geometry
    }

    AGENT_LOGS {
        uuid id PK
        uuid incident_id FK
        string agent_role
        string event_type
        text decision_reason
        int execution_duration_ms
        boolean conflict_resolved
        timestamp created_at
    }

    USERS {
        uuid id PK
        string email UK
        string password_hash
        string role
        boolean is_2fa_enabled
    }

    AUDIT_LOGS {
        uuid id PK
        uuid user_id FK
        string action
        string resource_type
        string status
        timestamp created_at
    }
```

---

## 4. Inter-Agent Message Protocol

All events flowing across the agent event bus adhere to the strict `MessageEnvelope` standard:

```typescript
export interface MessageEnvelope<T = unknown> {
  messageId: string;       // Unique UUID for the message
  correlationId: string;   // Incident ID or transaction trace
  timestamp: string;       // ISO 8601 UTC timestamp
  sender: AgentRole | 'API_GATEWAY' | 'SYSTEM';
  recipient: AgentRole | 'BROADCAST';
  eventType: AgentEventTypeEnum;
  priority: 1 | 2 | 3 | 4 | 5;
  payload: T;
}
```

### Key Event Types:
- `INCIDENT_CREATED`: Dispatched when an incident is submitted from Web/Mobile/Operator.
- `INCIDENT_VERIFIED`: Dispatched by Master Agent after AI confidence scoring and duplicate verification.
- `RESOURCE_REQUEST`: Parallel request sent to specialized agents (Hospital, Police, Fire, Disaster).
- `RESOURCE_ALLOCATED`: Dispatched by sub-agent with vehicle call-sign, estimated arrival time, and route coordinates.
- `RESOURCE_UNAVAILABLE`: Dispatched when resources of a given category are exhausted.
- `ESCALATION`: Escalates incident to Disaster Agent or triggers mutual aid protocols.
- `BED_COUNT_UPDATED`: Real-time telemetry broadcast when a hospital updates bed capacities.
- `ROUTE_UPDATE`: Real-time streaming coordinate waypoint updates as units travel toward incidents.

---

## 5. Seed City Geography: "Aegis Metropolis"

The seed dataset configures a sample metropolis:
- **Center**: Latitude `18.520430`, Longitude `73.856743`
- **5 Hospitals**:
  1. `CGH-CENTRAL`: Central General Hospital & Trauma Institute (Trauma Level 1, 120 available beds, 18 ICU, 10 ambulances)
  2. `SJM-NORTH`: St. Jude Emergency Medical Center (Trauma Level 2, 75 available beds, 12 ICU, 8 ambulances)
  3. `WMH-WEST`: Westside Memorial Hospital (Trauma Level 2, 54 available beds, 9 ICU, 6 ambulances)
  4. `SBA-SOUTH`: South Bay Apex Hospital (Trauma Level 3, 62 available beds, 8 ICU, 5 ambulances)
  5. `MEC-EAST`: Metro East Community Healthcare (Trauma Level 3, 45 available beds, 6 ICU, 4 ambulances)
- **4 Police Stations**:
  1. `P-HQ-CENTRAL`: Central Commissionerate (20 units)
  2. `P-NORTH`: Northside Precinct (14 units)
  3. `P-WEST`: West End Precinct (12 units)
  4. `P-SOUTH`: South Division (12 units)
- **4 Fire & Rescue Stations**:
  1. `FS-01-HQ`: Central HQ (8 trucks - Pumper, Ladder, Water Tender)
  2. `FS-02-NORTH`: North Industrial Station (6 trucks - Hazmat containment)
  3. `FS-03-WEST`: Westside Station (5 trucks - Rescue tender)
  4. `FS-04-SOUTH`: South Valley Station (4 trucks)
- **2 Disaster Relief Bases**:
  1. `NDRF-BAT-05`: 5th National Disaster Response Battalion (90 members, hydraulic cutters, sonar)
  2. `SDRF-CO-09`: 9th State Disaster Rapid Response Force (50 members, flood & high-angle rescue)

