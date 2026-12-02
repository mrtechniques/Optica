# System Architecture — OPTICA

## Overview

OPTICA is designed as a **modular monolith** multi-tenant SaaS platform serving optical retail businesses and clinics. All user personas (Super Admin, Owner, Manager, Staff, and Custom Roles) operate inside a single unified web application and a single backend API, with UI capabilities and API access governed by server-side tenant context, module activation, and permission rules.

## High-Level Topology

```text
[Next.js Web App (apps/web)]  --->  [Nginx Reverse Proxy]  --->  [NestJS Modular Monolith (apps/api)]
                                                                         │
                                                      ┌──────────────────┴──────────────────┐
                                                      ▼                                     ▼
                                              [PostgreSQL]                               [Redis]
                                      (Provider-independent,                       (Sessions, cache,
                                       strict tenant scoping)                       queues in later modules)
```

## Core Architectural Principles

1. **Modular Monolith First**: Domain modules reside in `apps/api/src/core/*` and `apps/api/src/modules/*`, communicating via explicit service interfaces and domain events rather than direct internal coupling.
2. **Strict Multi-Tenancy**: Every tenant-owned record carries organization scoping validated server-side from authenticated membership context. Client-supplied tenant identifiers are never trusted without verification.
3. **Provider-Independent Persistence**: PostgreSQL via Prisma ORM (introduced in upcoming data modules) avoids vendor lock-in.
4. **Unified Application**: One frontend codebase renders permission-aware and module-aware workspaces dynamically.
5. **Hybrid Module Activation**: Three-tier enforcement across Platform (Super Admin), Organization (Owner), and User (Role Permissions), validated on the backend.
