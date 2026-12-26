---
title: "Ch. 01 — Trade-offs in Data Systems Architecture"
summary: "Notes on DDIA 2nd Edition Chapter 1: OLTP vs. OLAP, warehouses and lakes, derived data, cloud vs. self-hosted, distributed systems, serverless, and microservices."
date: 2026-12-26
tags:
  - ddia
  - 2nd-edition
  - architecture
  - systems-design
---

> There are no solutions; there are only trade-offs.

In *Designing Data-Intensive Applications* (2nd Edition), Martin Kleppmann and Chris Riccomini open with a reality check: modern backend work rarely boils down to one "best" database or architecture. Most choices move complexity around instead of removing it.

Here are the core architectural contrasts from Chapter 1, kept short enough to actually finish reading.

---

## 1. Operational vs. Analytical Systems (OLTP vs. OLAP)

Applications usually talk to databases in two very different ways:

- **OLTP (Online Transaction Processing)** powers user-facing apps — logins, checkouts, updating a profile. Queries are fast, frequent, and touch only a few rows by key.
- **OLAP (Online Analytical Processing)** powers dashboards, reports, and ML features. Queries run less often, scan millions of rows, and usually read only a few columns to compute aggregates (`SUM`, `COUNT`, `AVG`).

| Dimension | OLTP (Operational) | OLAP (Analytical) |
| --- | --- | --- |
| Users | End users & app servers | Analysts, BI tools, data scientists |
| Access pattern | Many small reads/writes by key | Fewer huge scans & aggregations |
| Latency target | Milliseconds | Seconds to minutes |
| Storage layout | Usually row-oriented (B-trees) | Usually column-oriented |
| Examples | PostgreSQL, MySQL, DynamoDB | ClickHouse, Snowflake, BigQuery |

Running heavy analytical scans directly on your production OLTP database eats CPU, blows out caches, and slows down real users. That is why teams separate the two.

---

## 2. Data Warehouse

A **data warehouse** is a separate, read-only database built specifically for analytics across the whole company.

**Why it was created:**
1. To keep heavy analytical queries off production OLTP databases.
2. To combine data from many separate systems (billing, CRM, orders, support) into one clean, queryable place with a consistent schema.

Data usually moves from OLTP databases into a warehouse through an **ETL** (Extract, Transform, Load) or **ELT** pipeline. Because warehouses store data in columns and compress repeated values, scanning a billion rows for a single metric is orders of magnitude faster than doing it in PostgreSQL.

**Examples:** Snowflake, Google BigQuery, Amazon Redshift, ClickHouse.

---

## 3. Data Lake

A **data lake** is cheap object storage holding **raw data** in its original format — JSON logs, CSVs, clickstreams, images, or columnar files like Parquet — without forcing a strict schema before you write it.

You define the schema when you read the data (**schema-on-read**), rather than before storing it (**schema-on-write**).

| Dimension | Data Warehouse | Data Lake |
| --- | --- | --- |
| Data shape | Cleaned, structured, modeled | Raw: structured, semi-structured, unstructured |
| Schema | Schema-on-write | Schema-on-read |
| Primary users | BI analysts, SQL reporting | Data engineers, ML & data science teams |
| Cost & flexibility | Higher cost, strong governance | Cheap storage, high flexibility (risk of a "data swamp") |
| Examples | Snowflake, BigQuery, Redshift | Amazon S3, GCS, Azure Data Lake Storage |

In practice, the line has blurred into the **lakehouse** model — raw files sit in object storage, while open table formats like **Apache Iceberg** or **Delta Lake** add warehouse-like schemas, transactions, and SQL queries on top.

<figure>
  <svg viewBox="0 0 720 210" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Flow from OLTP operational databases through ETL/ELT into a Data Warehouse or Data Lake">
    <rect x="0" y="0" width="720" height="210" fill="#181a15" rx="3"/>
    <text x="20" y="26" font-family="Source Code Pro, monospace" font-size="10" fill="#8c9b9a" letter-spacing="1.2">OPERATIONAL VS. ANALYTICAL FLOW</text>

    <!-- OLTP boxes -->
    <rect x="24" y="48" width="150" height="44" fill="#12130f" stroke="#d28054" stroke-width="1.2" rx="2"/>
    <text x="99" y="67" text-anchor="middle" font-family="Source Code Pro, monospace" font-size="11" fill="#f3efe6">Orders DB</text>
    <text x="99" y="83" text-anchor="middle" font-family="Source Code Pro, monospace" font-size="9" fill="#8c9b9a">OLTP · row-oriented</text>

    <rect x="24" y="102" width="150" height="44" fill="#12130f" stroke="#d28054" stroke-width="1.2" rx="2"/>
    <text x="99" y="121" text-anchor="middle" font-family="Source Code Pro, monospace" font-size="11" fill="#f3efe6">Users / Billing</text>
    <text x="99" y="137" text-anchor="middle" font-family="Source Code Pro, monospace" font-size="9" fill="#8c9b9a">OLTP · low latency</text>

    <rect x="24" y="156" width="150" height="36" fill="#12130f" stroke="#8c9b9a" stroke-width="1" stroke-dasharray="3 2" rx="2"/>
    <text x="99" y="178" text-anchor="middle" font-family="Source Code Pro, monospace" font-size="10" fill="#d6d0c2">App Logs / Events</text>

    <!-- Arrows to ETL -->
    <path d="M174 70 L248 112" stroke="#8c9b9a" stroke-width="1.2" fill="none"/>
    <path d="M174 124 L248 124" stroke="#8c9b9a" stroke-width="1.2" fill="none"/>
    <path d="M174 174 L248 136" stroke="#8c9b9a" stroke-width="1.2" fill="none"/>

    <!-- ETL / ELT -->
    <rect x="248" y="96" width="128" height="56" fill="#12130f" stroke="#dcae6a" stroke-width="1.2" rx="2"/>
    <text x="312" y="119" text-anchor="middle" font-family="Source Code Pro, monospace" font-size="11" fill="#dcae6a">ETL / ELT</text>
    <text x="312" y="136" text-anchor="middle" font-family="Source Code Pro, monospace" font-size="9" fill="#8c9b9a">CDC · batch · stream</text>

    <!-- Arrows out -->
    <path d="M376 112 L448 80" stroke="#b7c98d" stroke-width="1.2" fill="none"/>
    <polygon points="448,80 439,79 443,87" fill="#b7c98d"/>
    <path d="M376 136 L448 158" stroke="#8c9b9a" stroke-width="1.2" fill="none"/>
    <polygon points="448,158 442,151 439,159" fill="#8c9b9a"/>

    <!-- Warehouse -->
    <rect x="448" y="48" width="248" height="60" fill="#12130f" stroke="#b7c98d" stroke-width="1.2" rx="2"/>
    <text x="572" y="71" text-anchor="middle" font-family="Source Code Pro, monospace" font-size="11" fill="#f3efe6">Data Warehouse (OLAP)</text>
    <text x="572" y="88" text-anchor="middle" font-family="Source Code Pro, monospace" font-size="9" fill="#8c9b9a">Structured · schema-on-write</text>
    <text x="572" y="101" text-anchor="middle" font-family="Source Code Pro, monospace" font-size="9" fill="#b7c98d">Snowflake · BigQuery · Redshift</text>

    <!-- Lake -->
    <rect x="448" y="126" width="248" height="60" fill="#12130f" stroke="#8c9b9a" stroke-width="1.2" rx="2"/>
    <text x="572" y="149" text-anchor="middle" font-family="Source Code Pro, monospace" font-size="11" fill="#f3efe6">Data Lake / Lakehouse</text>
    <text x="572" y="166" text-anchor="middle" font-family="Source Code Pro, monospace" font-size="9" fill="#8c9b9a">Raw files · schema-on-read</text>
    <text x="572" y="179" text-anchor="middle" font-family="Source Code Pro, monospace" font-size="9" fill="#d6d0c2">S3 · Parquet · Apache Iceberg</text>
  </svg>
  <figcaption>Operational databases serve live traffic; analytical copies live downstream so heavy queries never contend with users.</figcaption>
</figure>

---

## 4. Systems of Record vs. Derived Data Systems

This distinction is one of the most useful mental models in the entire book:

- A **system of record** (source of truth) holds the authoritative version of your data. Every new fact is written here once. If it is lost, you cannot recreate it.
  - *Examples:* your primary PostgreSQL orders table, a ledger database, an immutable event log.
- A **derived data system** is built by transforming or copying data from a system of record to make specific reads fast. If you wipe it, you can rebuild it from the source.
  - *Examples:* a Redis cache, an Elasticsearch index, a database secondary index, a materialized view, a data warehouse, or ML embeddings.

<figure>
  <svg viewBox="0 0 720 185" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="One system of record fanning out into derived data systems: cache, search index, materialized view, and analytics warehouse">
    <rect x="0" y="0" width="720" height="185" fill="#181a15" rx="3"/>
    <text x="20" y="26" font-family="Source Code Pro, monospace" font-size="10" fill="#8c9b9a" letter-spacing="1.2">ONE SOURCE OF TRUTH, MANY READ VIEWS</text>

    <!-- System of Record -->
    <rect x="28" y="66" width="196" height="72" fill="#12130f" stroke="#d28054" stroke-width="1.4" rx="2"/>
    <text x="126" y="92" text-anchor="middle" font-family="Source Code Pro, monospace" font-size="11" fill="#f3efe6">System of Record</text>
    <text x="126" y="109" text-anchor="middle" font-family="Source Code Pro, monospace" font-size="9" fill="#d28054">authoritative · normalized</text>
    <text x="126" y="124" text-anchor="middle" font-family="Source Code Pro, monospace" font-size="9" fill="#8c9b9a">e.g. PostgreSQL / Event Log</text>

    <!-- Fan-out lines -->
    <path d="M224 102 L290 102 L290 56 L360 56" stroke="#8c9b9a" stroke-width="1.1" fill="none"/>
    <path d="M290 102 L290 102 L360 102" stroke="#8c9b9a" stroke-width="1.1" fill="none"/>
    <path d="M290 102 L290 148 L360 148" stroke="#8c9b9a" stroke-width="1.1" fill="none"/>
    <text x="257" y="95" text-anchor="middle" font-family="Source Code Pro, monospace" font-size="9" fill="#8c9b9a">derive</text>

    <!-- Derived boxes -->
    <rect x="360" y="38" width="328" height="36" fill="#12130f" stroke="#b7c98d" stroke-width="1" rx="2"/>
    <text x="376" y="60" font-family="Source Code Pro, monospace" font-size="10.5" fill="#f3efe6">Cache</text>
    <text x="672" y="60" text-anchor="end" font-family="Source Code Pro, monospace" font-size="9.5" fill="#8c9b9a">Redis — sub-ms hot reads</text>

    <rect x="360" y="84" width="328" height="36" fill="#12130f" stroke="#b7c98d" stroke-width="1" rx="2"/>
    <text x="376" y="106" font-family="Source Code Pro, monospace" font-size="10.5" fill="#f3efe6">Search Index</text>
    <text x="672" y="106" text-anchor="end" font-family="Source Code Pro, monospace" font-size="9.5" fill="#8c9b9a">Elasticsearch — full-text</text>

    <rect x="360" y="130" width="328" height="36" fill="#12130f" stroke="#b7c98d" stroke-width="1" rx="2"/>
    <text x="376" y="152" font-family="Source Code Pro, monospace" font-size="10.5" fill="#f3efe6">Analytics / Warehouse</text>
    <text x="672" y="152" text-anchor="end" font-family="Source Code Pro, monospace" font-size="9.5" fill="#8c9b9a">ClickHouse / BigQuery — aggregates</text>
  </svg>
  <figcaption>Derived data is redundant on purpose. You can drop it and rebuild it whenever the query pattern changes.</figcaption>
</figure>

The trade-off: **freshness and sync complexity.** Keeping derived copies consistent with the source of truth is where half of backend bugs live.

---

## 5. Self-Hosted vs. Cloud-Native

DDIA 2nd Edition pays much more attention to how systems are actually operated:

- **Self-hosted** means you run and manage the database, backups, upgrades, failover, and networking yourself (on bare metal, VMs, or your own Kubernetes cluster).
- **Cloud-native / managed services** push that operational burden to a provider (RDS/Aurora, Snowflake, BigQuery, Confluent Cloud, S3) and decouple compute from storage so each can scale independently.

| Use **Cloud-Native** when… | Use **Self-Hosted** when… |
| --- | --- |
| Small team — engineering time beats infra bills | Strict regulatory, air-gapped, or data-residency rules |
| Spiky or unpredictable traffic | Predictable, high-volume workloads where cloud egress/markup hurts |
| You want fast time-to-market & built-in HA | You need deep OS/kernel tuning or zero vendor lock-in |

A good default: start with managed services until the cost, compliance, or control limit actually hurts.

---

## 6. Distributed Systems

A **distributed system** runs across multiple machines connected by a network. You should only go distributed when a single machine can no longer keep up — Kleppmann's advice is simple: if one fast machine solves your problem, use it.

**Pros:**
- **Scalability:** add machines when CPU, RAM, or disk hit a single-node ceiling.
- **Fault tolerance:** if one node dies, another can keep serving requests.
- **Low latency globally:** place replicas closer to users in different regions.

**Cons:**
- **Partial failures:** the network drops packets, nodes pause or die silently, and clocks drift.
- **Consistency headaches:** keeping state in sync across machines is fundamentally hard.
- **Operational cost:** debugging, tracing, deploying, and testing are far harder than on one box.

---

## 7. Serverless

**Serverless** means you write code (or run queries) without provisioning, patching, or keeping servers running yourself. The platform scales from **zero to many** automatically and bills you per request, millisecond, or bytes scanned.

Examples include **AWS Lambda**, **Cloudflare Workers**, and serverless databases like **Neon** or **DynamoDB on-demand**.

- **Good for:** bursty or idle workloads, glue jobs, webhooks, fast prototypes, and teams with minimal ops capacity.
- **Watch out for:** cold starts, execution time limits, vendor lock-in, and unpredictable bills under constant heavy traffic.

---

## 8. Microservices

Instead of deploying one big codebase (**monolith**), a **microservices** architecture splits the backend into small, independently deployable services — each owning its own API and usually its own database.

**Pros:**
- **Team autonomy:** separate teams can build, deploy, and scale their service without stepping on each other.
- **Independent scaling:** scale only the hot service instead of the whole app.
- **Fault isolation:** a crash in recommendations does not have to take down checkout (if designed carefully).

**Cons:**
- **Distributed complexity:** every internal function call becomes a network call that can time out or fail.
- **Data consistency:** you lose simple cross-table SQL joins and single-database ACID transactions.
- **Operational overhead:** you now need service discovery, distributed tracing, contract versioning, and multiple CI/CD pipelines.

<figure>
  <svg viewBox="0 0 720 145" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Trade-off spectrum from single-node monolith to distributed microservices and serverless">
    <rect x="0" y="0" width="720" height="145" fill="#181a15" rx="3"/>
    <text x="20" y="26" font-family="Source Code Pro, monospace" font-size="10" fill="#8c9b9a" letter-spacing="1.2">THE CORE ARCHITECTURE SPECTRUM</text>

    <!-- Main axis -->
    <line x1="60" y1="74" x2="660" y2="74" stroke="#8c9b9a" stroke-width="1.5"/>
    <polygon points="60,74 70,69 70,79" fill="#b7c98d"/>
    <polygon points="660,74 650,69 650,79" fill="#d28054"/>

    <!-- Left node -->
    <circle cx="150" cy="74" r="5" fill="#b7c98d"/>
    <text x="150" y="54" text-anchor="middle" font-family="Source Code Pro, monospace" font-size="11" fill="#f3efe6">Single-Node / Monolith</text>
    <text x="150" y="100" text-anchor="middle" font-family="Source Code Pro, monospace" font-size="9" fill="#b7c98d">simpler · ACID · easy debug</text>
    <text x="150" y="114" text-anchor="middle" font-family="Source Code Pro, monospace" font-size="9" fill="#8c9b9a">single-box ceiling</text>

    <!-- Middle node -->
    <circle cx="360" cy="74" r="5" fill="#dcae6a"/>
    <text x="360" y="54" text-anchor="middle" font-family="Source Code Pro, monospace" font-size="11" fill="#f3efe6">Modular + Managed</text>
    <text x="360" y="100" text-anchor="middle" font-family="Source Code Pro, monospace" font-size="9" fill="#dcae6a">sweet spot for most teams</text>
    <text x="360" y="114" text-anchor="middle" font-family="Source Code Pro, monospace" font-size="9" fill="#8c9b9a">one DB + derived read stores</text>

    <!-- Right node -->
    <circle cx="570" cy="74" r="5" fill="#d28054"/>
    <text x="570" y="54" text-anchor="middle" font-family="Source Code Pro, monospace" font-size="11" fill="#f3efe6">Distributed / Microservices</text>
    <text x="570" y="100" text-anchor="middle" font-family="Source Code Pro, monospace" font-size="9" fill="#d28054">scale · team autonomy</text>
    <text x="570" y="114" text-anchor="middle" font-family="Source Code Pro, monospace" font-size="9" fill="#8c9b9a">network faults · high ops cost</text>
  </svg>
  <figcaption>Start on the left. Only move right when real traffic, availability, or org size forces you to pay the complexity tax.</figcaption>
</figure>

---

## Takeaway

Most bad architecture decisions happen when teams copy the right side of the spectrum for a problem that comfortably fits on the left. Know your read/write patterns, separate operational traffic from analytics, keep one clear system of record, and earn every piece of distributed complexity before you add it.
