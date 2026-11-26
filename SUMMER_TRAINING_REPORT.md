# SUMMER TRAINING REPORT

---

## **DESIGN AND IMPLEMENTATION OF A HIGH-CONCURRENCY, SERVER-AUTHORITATIVE REAL-TIME MULTIPLAYER GAME ENGINE AND BACKEND ARCHITECTURE (PROJECT DICEY)**

---

### **Submitted in Partial Fulfillment of the Requirements for the Degree of**
### **MASTER OF COMPUTER APPLICATIONS (MCA)**
### **Session: 2026 – 2027**

---

<br>

**Submitted By:**  
**SHUBHAM PATEL**  
**University Roll Number:** 250231068  
Master of Computer Applications (MCA)  
Department of Computer Science and Engineering  

<br>

**Under the Guidance and Supervision of:**  
**DR. BHARAT BHUSHAN SAGAR**  
Department of Computer Science and Engineering  

<br>

![University Logo](https://hbtu.ac.in/wp-content/uploads/2021/04/HBTU-Logo-1.png)

<br>

### **DEPARTMENT OF COMPUTER SCIENCE AND ENGINEERING**
### **HARCOURT BUTLER TECHNICAL UNIVERSITY (HBTU)**
### **KANPUR – 208002, UTTAR PRADESH, INDIA**

---

\newpage

## **CANDIDATE'S DECLARATION**

I, **Shubham Patel**, University Roll Number **250231068**, student of **Master of Computer Applications (MCA)**, Department of Computer Science and Engineering, **Harcourt Butler Technical University (HBTU)**, Kanpur, Uttar Pradesh, hereby declare that the summer training project report entitled:

> **"DESIGN AND IMPLEMENTATION OF A HIGH-CONCURRENCY, SERVER-AUTHORITATIVE REAL-TIME MULTIPLAYER GAME ENGINE AND BACKEND ARCHITECTURE (PROJECT DICEY)"**

is an authentic record of original project work and technical development carried out by me during the academic session **2026 – 2027** under the esteemed supervision and guidance of **Dr. Bharat Bhushan Sagar**, Department of Computer Science and Engineering, Harcourt Butler Technical University, Kanpur.

I further declare that this report is submitted in partial fulfillment of the requirements for the award of the degree of Master of Computer Applications (MCA). The matter embodied in this report has not been submitted by me or any other candidate to this or any other university or institution for the award of any degree, diploma, or certificate.

<br><br>

**Date:** 25th November 2026  
**Place:** Kanpur, Uttar Pradesh, India  

<br><br>

____________________________________  
**SHUBHAM PATEL**  
Roll Number: 250231068  
Master of Computer Applications (MCA)  
Department of Computer Science and Engineering  
Harcourt Butler Technical University, Kanpur  

---

\newpage

## **CERTIFICATE OF APPROVAL**

This is to certify that the Summer Training Project Report entitled:

> **"DESIGN AND IMPLEMENTATION OF A HIGH-CONCURRENCY, SERVER-AUTHORITATIVE REAL-TIME MULTIPLAYER GAME ENGINE AND BACKEND ARCHITECTURE (PROJECT DICEY)"**

submitted by **Shubham Patel** (University Roll Number: **250231068**) in partial fulfillment of the requirements for the award of the degree of **Master of Computer Applications (MCA)** in the Department of Computer Science and Engineering, **Harcourt Butler Technical University (HBTU)**, Kanpur, Uttar Pradesh, for the academic session **2026 – 2027**, is a bona fide record of the work carried out under my personal supervision and guidance.

The project embodies original and rigorous engineering work in distributed backend systems, in-memory concurrency controls, cryptographic state machines, and real-time WebSocket communication pipelines. The report satisfies the academic standards and technical criteria stipulated by the university.

<br><br><br>

____________________________________  
**DR. BHARAT BHUSHAN SAGAR**  
Supervisor / Guide  
Department of Computer Science and Engineering  
Harcourt Butler Technical University (HBTU)  
Kanpur, Uttar Pradesh  

<br><br><br>

____________________________________  
**HEAD OF DEPARTMENT**  
Department of Computer Science and Engineering  
Harcourt Butler Technical University (HBTU)  
Kanpur, Uttar Pradesh  

---

\newpage

## **ACKNOWLEDGEMENT**

The successful design, engineering, and deployment of this high-concurrency backend system for **Project Dicey** would not have been possible without the invaluable guidance, constructive critique, and academic encouragement of several individuals whom I wish to express my deepest gratitude.

First and foremost, I express my profound sense of gratitude and sincere indebtedness to my project guide and mentor, **Dr. Bharat Bhushan Sagar**, Department of Computer Science and Engineering, **Harcourt Butler Technical University (HBTU)**, Kanpur, Uttar Pradesh. His deep technical acumen, constant motivation, insightful suggestions, and meticulous reviews throughout the summer training period provided the intellectual foundation and practical rigor necessary to execute this complex distributed systems project.

I extend my heartfelt thanks to the **Head of the Department**, Department of Computer Science and Engineering, Harcourt Butler Technical University, Kanpur, for providing state-of-the-art infrastructural and computing facilities that enabled seamless research, benchmarking, and implementation.

I also take this opportunity to thank all the esteemed faculty members and laboratory staff of the Department of Computer Science and Engineering for their direct and indirect support, technical discussions, and academic encouragement during the academic session **2026 – 2027**.

Finally, I express my warmest thanks to my parents and peers whose constant encouragement, understanding, and unwavering support served as a perennial source of inspiration throughout this endeavor.

<br><br>

**SHUBHAM PATEL**  
Roll Number: 250231068  
Master of Computer Applications (MCA)  
Harcourt Butler Technical University, Kanpur  

---

\newpage

## **ABSTRACT / EXECUTIVE SUMMARY**

In contemporary multiplayer gaming and distributed applications, maintaining strict determinism, real-time synchronization, cheat resistance, and horizontal scalability is a classical distributed systems challenge. Traditional peer-to-peer (P2P) or client-trust architectures inevitably suffer from state desynchronization, packet tampering, and vulnerability to malicious clients. 

This summer training project report details the architectural design, algorithmic formalisms, and production implementation of the backend infrastructure for **Project Dicey**—a high-performance, server-authoritative, real-time multiplayer board game platform built with **TypeScript**, **Node.js (Node JavaScript Runtime)**, **Express (Express Web Application Framework)**, **Redis (Remote Dictionary Server)**, **MongoDB (Mongo Database)**, and **WebSockets**.

The core system is engineered around six fundamental distributed computing principles:
1. **Absolute Server-Authoritativeness and Cryptographic Fairness:** The client functions strictly as an untrusted rendering layer. All game transitions, piece coordinates, validation rules, and dice outcomes are computed server-side using a Cryptographically Secure Pseudo-Random Number Generator (CSPRNG) based on Node.js `crypto.randomInt`.
2. **Optimistic Concurrency Control with Atomic Lua Compare-And-Set (CAS):** To prevent race conditions, dirty writes, and lost updates in high-frequency game sessions, state mutations execute through an atomic Lua script within Redis, verifying monotonically increasing state revisions before committing.
3. **Dual-Store Architecture with Transactional Outbox Pattern:** High-frequency, sub-millisecond game state updates reside purely in-memory in Redis with active Time-To-Live (TTL) eviction, while user credentials, profiles, and completed match records are durably committed to MongoDB using an atomic transactional outbox worker that guarantees idempotency and zero data loss even during transient database partitions.
4. **Autonomous, Decentralized Turn Lifecycle Management:** Rather than relying on fragile client heartbeats or cron workers, the backend implements an autonomous Turn Deadline Worker powered by Redis Sorted Sets (`ZSET`), automatically executing forfeit or auto-play logic when turn timers expire.
5. **Zero-Token-in-URL Ticket-Based Real-Time Handshake:** To prevent credential leakage in reverse proxy logs, WebSocket connections are authenticated via short-lived, single-use SHA-256 (Secure Hash Algorithm 256-bit) hashed tickets generated via authenticated REST APIs, coupled with Redis Pub/Sub (Publish/Subscribe) multi-instance message fanout.
6. **Defense-in-Depth Security & Session Hardening:** The platform incorporates dual-token JSON Web Token (JWT) sessions delivered exclusively via HTTP-Only, SameSite cookies with cryptographically enforced refresh token rotation, reuse detection blacklisting, and Redis-backed sliding window rate limiters.

The entire backend ecosystem has been thoroughly verified using comprehensive unit, integration, and end-to-end (E2E) automated test suites, and containerized using multi-stage Docker builds orchestrated with Docker Compose and reverse-proxied via Nginx.

---

\newpage

## **TABLE OF CONTENTS**

- **Candidate's Declaration**
- **Certificate of Approval**
- **Acknowledgement**
- **Abstract / Executive Summary**
- **List of Figures**
- **List of Tables**
- **List of Abbreviations and Acronyms**
- **Chapter 1: Introduction and Project Overview**
  - 1.1 Project Overview & Purpose
  - 1.2 Industry Context: Client-Server vs. Server-Authoritative Architecture
  - 1.3 Scope of the Project (Backend Focus)
  - 1.4 Objectives of the Summer Training
  - 1.5 Organization of the Report
- **Chapter 2: Literature Review and Technology Stack Evaluation**
  - 2.1 Evolution of Real-Time Distributed Gaming Engines
  - 2.2 TypeScript & Node.js Runtime: Asynchronous Event-Driven Architecture
  - 2.3 Express Framework: Modular RESTful Routing
  - 2.4 Redis: In-Memory Key-Value Store, Pub/Sub, and Lua Scripting
  - 2.5 MongoDB: Document-Oriented Database for Durable Persistence
  - 2.6 The WebSocket Protocol (RFC 6455): Full-Duplex Real-Time Data Streaming
  - 2.7 Cryptographic Primitives: Bcrypt, SHA-256, and CSPRNG
- **Chapter 3: System Architecture and High-Level Design (HLD)**
  - 3.1 Architectural Paradigm and Component Decoupling
  - 3.2 System Component Topology & Data Flow
  - 3.3 State Machine and Game Lifecycle Formalism
  - 3.4 Concurrency Control: Redis Lua Compare-And-Set (CAS) Mechanism
  - 3.5 Real-Time Communication Pipeline & Redis Pub/Sub Distribution
  - 3.6 Fault Tolerance and Network Partition Handling
- **Chapter 4: Detailed Backend Design & Subsystem Implementation**
  - 4.1 Authentication and Identity Management Subsystem
  - 4.2 Room Management & Lobby Coordination Subsystem
  - 4.3 Pure Server-Authoritative Ludo Game Engine
  - 4.4 Automated Turn Deadline & Timeout Subsystem
  - 4.5 Real-Time WebSocket Gateway & Ticket Handshake Protocol
  - 4.6 Match History & Transactional Outbox Worker
- **Chapter 5: Database Modeling and Key-Space Architecture**
  - 5.1 MongoDB Document Schemas and Compound Indexing
  - 5.2 Redis In-Memory Key-Space Layout and Data Structures
  - 5.3 Data Lifecycle, Durability Windows, and Eviction Policies
- **Chapter 6: RESTful API and WebSocket Protocol Specifications**
  - 6.1 Authentication and Session Endpoints
  - 6.2 Room Lifecycle and Gameplay Endpoints
  - 6.3 Match Analytics and User Statistics Endpoints
  - 6.4 Realtime Ticket and WebSocket Bidirectional Framing
- **Chapter 7: Security Engineering and Threat Mitigation**
  - 7.1 Cross-Site Scripting (XSS) and Cross-Site Request Forgery (CSRF) Mitigation
  - 7.2 Distributed Denial of Service (DDoS) and Sliding Window Rate Limiting
  - 7.3 Cryptographic Randomness and Anti-Cheat Enforcement
  - 7.4 Input Sanitization, Schema Validation with Zod, and Error Shielding
- **Chapter 8: Verification, Testing, and Quality Assurance**
  - 8.1 Testing Strategy and Test Pyramid
  - 8.2 Pure Engine Unit Testing
  - 8.3 Authentication & Session End-to-End Testing
  - 8.4 Room Lifecycle & Concurrency Simulation Testing
  - 8.5 Automated Test Suite Execution and Code Health
- **Chapter 9: Deployment, Containerization, and DevOps Pipeline**
  - 9.1 Multi-Stage Docker Containerization
  - 9.2 Docker Compose Multi-Container Orchestration
  - 9.3 Nginx Reverse Proxy, SSL/TLS Termination, and WebSocket Upgrades
  - 9.4 Environment Configuration and Secret Isolation
- **Chapter 10: Conclusion, Limitations, and Future Scope**
  - 10.1 Key Learnings and Achievements of Summer Training
  - 10.2 Architectural Limitations
  - 10.3 Future Research and Engineering Roadmap
- **References and Bibliography**

---

\newpage

## **LIST OF FIGURES**

- **Figure 3.1:** High-Level Component Topology of Project Dicey Backend.
- **Figure 3.2:** State Diagram of the Server-Authoritative Game Engine.
- **Figure 3.3:** Sequence Diagram of a Player Move Execution via Redis Lua CAS.
- **Figure 4.1:** Dual-Token JWT Authentication and Refresh Token Rotation Flow.
- **Figure 4.2:** 52-Cell Shared Track and Home-Lane Coordinate Mapping.
- **Figure 4.3:** Real-Time WebSocket Ticket Handshake Sequence.
- **Figure 4.4:** Transactional Outbox Pattern for Asynchronous Match Durability.
- **Figure 5.1:** Entity-Relationship Representation of MongoDB Collections.
- **Figure 9.1:** Production Container Topology with Docker Compose and Nginx.

---

\newpage

## **LIST OF TABLES**

- **Table 2.1:** Architectural Comparison: Traditional Gaming Backends vs. Project Dicey.
- **Table 3.1:** Dicey Backend Architectural Components and Responsibilities.
- **Table 4.1:** Ludo Board Coordinate System and Track Segment Offsets.
- **Table 4.2:** Ludo Game Engine State Machine Rule Profiles.
- **Table 5.1:** Redis Key-Space Families, Data Structures, and TTL Policies.
- **Table 6.1:** RESTful API Specification for Authentication Subsystem.
- **Table 6.2:** RESTful API Specification for Room and Gameplay Subsystems.
- **Table 6.3:** WebSocket Application Message Envelopes and Payloads.
- **Table 7.1:** Threat Vector Matrix and Implemented Security Controls.
- **Table 8.1:** Summary of Automated Unit and End-to-End Test Suites.

---

\newpage

## **LIST OF ABBREVIATIONS AND ACRONYMS**

In accordance with strict academic guidelines, all technical terms, organizations, protocols, and architectural patterns are documented with their complete full forms:

- **HBTU:** Harcourt Butler Technical University
- **MCA:** Master of Computer Applications
- **CSE:** Computer Science and Engineering
- **API:** Application Programming Interface
- **REST:** Representational State Transfer
- **HTTP:** HyperText Transfer Protocol
- **HTTPS:** HyperText Transfer Protocol Secure
- **URI:** Uniform Resource Identifier
- **URL:** Uniform Resource Locator
- **WS:** WebSocket
- **WSS:** WebSocket Secure
- **JSON:** JavaScript Object Notation
- **JWT:** JSON Web Token
- **CAS:** Compare-And-Set
- **ACID:** Atomicity, Consistency, Isolation, Durability
- **CSPRNG:** Cryptographically Secure Pseudo-Random Number Generator
- **TTL:** Time-To-Live
- **AOF:** Append-Only File (Redis Persistence Mechanism)
- **RDB:** Redis Database Backup (Snapshot Persistence)
- **SPA:** Single Page Application
- **CORS:** Cross-Origin Resource Sharing
- **CSRF:** Cross-Site Request Forgery
- **XSS:** Cross-Site Scripting
- **DDoS:** Distributed Denial of Service
- **SHA:** Secure Hash Algorithm
- **HMAC:** Hash-Based Message Authentication Code
- **UUID:** Universally Unique Identifier
- **RFC:** Request For Comments (Internet Engineering Task Force Standard)
- **E2E:** End-to-End (Testing)
- **FIFO:** First-In, First-Out
- **ZSET:** Sorted Set (Redis Data Structure)
- **I/O:** Input / Output
- **CPU:** Central Processing Unit
- **RAM:** Random Access Memory
- **SSL:** Secure Sockets Layer
- **TLS:** Transport Layer Security
- **DNS:** Domain Name System
- **VM:** Virtual Machine
- **OS:** Operating System
- **CLI:** Command Line Interface

---

\newpage

# **CHAPTER 1: INTRODUCTION AND PROJECT OVERVIEW**

## **1.1 Project Overview & Purpose**

Real-time interactive applications and multiplayer web games present stringent architectural challenges in distributed computing. Players demand instantaneous feedback, smooth synchronization, and uninterrupted state continuity, while game operators require absolute integrity, cheat-proof game logic, and rock-solid session security.

**Project Dicey** is a modern, enterprise-grade, turn-based multiplayer board game platform specifically engineered for the classic board game of Ludo. Unlike recreational or prototype web games where the browser controls game physics, dice values, and movement validity, Project Dicey is built upon an uncompromising **server-authoritative distributed paradigm**. In this architecture, the web browser is treated as an inherently untrusted, stateless display terminal. Every user intention—whether joining a lobby, rolling a die, moving a token, or forfeiting a match—is submitted as a cryptographic command to a decoupled, resilient, and highly concurrent backend engine.

The backend infrastructure of Project Dicey is developed in **TypeScript** executed on the **Node.js (Node JavaScript Runtime)** platform, using **Express (Express Web Application Framework)** for HTTP routing, **Redis (Remote Dictionary Server)** for high-throughput in-memory state coordination, **MongoDB (Mongo Database)** for durable transactional persistence, and the **WebSocket (RFC 6455)** protocol for full-duplex, low-latency client synchronization.

## **1.2 Industry Context: Client-Server vs. Server-Authoritative Architecture**

Historically, web-based casual multiplayer games have suffered from systemic security vulnerabilities due to client-side state manipulation. In naive client-centric or peer-to-peer designs:
1. **Client-Determined Randomness:** The client rolls a virtual die using Math.random() in JavaScript and broadcasts the result to peers or the server. Malicious players can easily manipulate memory, tamper with scripts, or replay HTTP payloads to roll sixes on demand.
2. **Client-Determined Movement Rules:** Clients calculate their own piece paths and target cells. Without rigorous server-side geometric verification, players can skip cells, enter opponent lanes, or bypass blockades.
3. **Race Conditions and Desynchronization:** When multiple actions arrive concurrently, naive backends without atomic locks suffer from lost updates, corrupted states, and inconsistent views across connected clients.

Project Dicey completely resolves these vulnerabilities by adopting a strict **Server-Authoritative State Machine** architecture:
- **Dice values are generated solely on the server** using Cryptographically Secure Pseudo-Random Number Generation (`node:crypto` CSPRNG).
- **Game rules are encoded in a pure, stateless engine** that receives an immutable game snapshot, performs exhaustive mathematical and geometric validation, and emits a deterministic new snapshot and domain events.
- **Concurrency is enforced using atomic Lua scripts** operating inside an in-memory Redis instance, utilizing Compare-And-Set (CAS) semantics on monotonically increasing revision counters.

## **1.3 Scope of the Project (Backend Focus)**

This summer training report is strictly focused on the **Backend Engineering, System Design, Distributed Concurrency, and Infrastructure** of Project Dicey. The scope encompasses:
- Implementation of an enterprise-grade RESTful API using Express and TypeScript.
- Design of a pure, deterministic, server-authoritative Ludo game engine implementing standard international tournament rule profiles.
- Implementation of a dual-token JWT authentication engine with single-use refresh token rotation, token family tracking, and Redis-backed session revocation.
- Design of an in-memory lobby and room management subsystem with invite code indexing and atomic player enrollment.
- Engineering of a high-throughput real-time WebSocket gateway utilizing one-time ticket authentication and Redis Pub/Sub multi-node message fanout.
- Implementation of an autonomous Turn Deadline Worker using Redis Sorted Sets (`ZSET`) to handle player timeouts without human or client intervention.
- Implementation of a Transactional Outbox Worker ensuring eventual consistency and idempotent persistence of completed match analytics into MongoDB.
- Comprehensive end-to-end and unit testing covering edge cases, race conditions, and cryptographic integrity.
- Multi-stage containerization with Docker and Nginx reverse proxy configuration.

*(Note: In accordance with the academic guidelines for this backend-focused summer training, client-side UI rendering, Cascading Style Sheets, and DOM component trees are deliberately excluded from this report).*

## **1.4 Objectives of the Summer Training**

The primary pedagogical and technical objectives accomplished during this summer training include:
1. **Mastery of High-Concurrency Distributed Architecture:** Designing distributed state stores capable of sub-millisecond atomic mutations and optimistic locking using Redis Lua scripts.
2. **Deepening Cryptographic and Authentication Security:** Engineering enterprise-grade authentication incorporating HttpOnly cookies, CSRF protection, CSPRNG token generation, Bcrypt password hashing, and token revocation blacklists.
3. **Mastery of Event-Driven Asynchronous Programming:** Leveraging the Node.js event loop, non-blocking I/O, asynchronous worker loops, and WebSocket streaming protocols.
4. **Architectural Separation of Concerns:** Establishing a clean architectural boundary between the transport layer (REST / WebSocket), business logic services (Room / Auth / Match), pure domain rules (Game Engine), and persistence tiers (Redis / MongoDB).
5. **Quality Assurance and Resilient Engineering:** Writing extensive automated test suites simulating malicious inputs, network reconnects, token reuse attacks, and concurrency races.

## **1.5 Organization of the Report**

The remainder of this report is organized into ten distinct, sequentially structured chapters:
- **Chapter 2** presents a comprehensive literature review and comparative evaluation of the chosen technology stack.
- **Chapter 3** elaborates the system architecture, component topology, state machines, and concurrency formalisms.
- **Chapter 4** provides an in-depth implementation analysis of the core backend subsystems.
- **Chapter 5** presents the database schemas, Redis key-space design, and data lifecycle management.
- **Chapter 6** details the comprehensive RESTful API and WebSocket communication specifications.
- **Chapter 7** explores security engineering, vulnerability mitigations, and anti-cheat mechanisms.
- **Chapter 8** details the verification, testing, and quality assurance methodologies.
- **Chapter 9** discusses deployment architectures, Docker containerization, and Nginx configurations.
- **Chapter 10** concludes the report with key learnings, architectural limitations, and future research directions.

---

\newpage

# **CHAPTER 2: LITERATURE REVIEW AND TECHNOLOGY STACK EVALUATION**

## **2.1 Evolution of Real-Time Distributed Gaming Engines**

Multiplayer network architecture has evolved through three distinct paradigms over the past three decades:
1. **Peer-to-Peer (P2P) Lockstep Architecture:** Popularized in early local area network games (such as Doom and Age of Empires), each client transmitted player inputs to every other client. Simulation proceeded only when inputs from all peers for a given tick were acknowledged. While minimizing server bandwidth, this approach is fundamentally unsuited for web applications due to vulnerability to cheat engines, arbitrary packet injection, and high latency vulnerability where the slowest client stalls the entire simulation.
2. **Client-Authoritative Client-Server Architecture:** In this model, clients calculate the physical state, positions, and outcomes, periodically sending state summaries to a central server that acts as a dumb relay. While computationally cheap for servers, this model enables catastrophic cheating (e.g., speed hacks, teleportation, impossible dice rolls).
3. **Server-Authoritative State-Synchronization Architecture:** Pioneered by modern commercial game engines and adopted by **Project Dicey**, the server is the absolute sole arbiter of truth. Clients transmit only raw **intentions** (e.g., `request roll`, `request move token 2`). The server executes the intention against an authoritative state machine, verifies game invariants, updates internal state, and broadcasts the committed state to connected clients.

```
+---------------------------------------------------------------------------------------+
|                                    TABLE 2.1                                          |
|                ARCHITECTURAL COMPARISON: GAMING BACKEND PARADIGMS                     |
+------------------------------+--------------------+----------------+------------------+
| Feature / Characteristic     | Peer-to-Peer (P2P) | Client-Trust   | Project Dicey    |
+------------------------------+--------------------+----------------+------------------+
| Source of Truth              | Distributed / None | Browser Client | Server Engine    |
| Cheat Resistance             | Extremely Low      | Very Low       | Absolute (100%)  |
| Concurrency Control          | Lockstep Sync      | Optimistic Rel | Redis Lua CAS    |
| Randomness Generation        | Shared Seed/Client | Client Math    | Server CSPRNG    |
| Reconnect State Recovery     | Difficult / Replay | Client Resend  | Redis Snapshot   |
| Disconnection Handling       | Game Stalls        | Orphaned Room  | Autonomous Worker|
+------------------------------+--------------------+----------------+------------------+
```

## **2.2 TypeScript & Node.js Runtime: Asynchronous Event-Driven Architecture**

The backend is built using **TypeScript (v5.9)** executing within the **Node.js (Node JavaScript Runtime)** environment (v22+ LTS). 

### 2.2.1 Event Loop and Non-Blocking I/O
Node.js operates on a single-threaded event loop utilizing the `libuv` multi-platform asynchronous I/O library. Multiplayer game servers are predominantly I/O-bound rather than CPU-bound: they ingest network packets, query databases, execute atomic transactions, and broadcast payloads. The event-driven, non-blocking model allows a single Node.js process to handle thousands of concurrent client connections with minimal memory overhead compared to thread-per-connection architectures (such as Apache HTTP Server).

### 2.2.2 Static Type Safety in Distributed Systems
In a complex state machine like Ludo, runtime errors such as `undefined` token indexes, invalid color enumerations, or malformed payloads can destabilize live games. TypeScript introduces compile-time type invariants, generic constraints, and strict null checking without imposing any runtime performance overhead. Domain types (`GameState`, `GamePlayer`, `GameToken`, `PlayerColor`, `GameConfig`) are strictly verified across all controllers, services, and engine boundaries.

## **2.3 Express Framework: Modular RESTful Routing**

**Express (Express Web Application Framework v5)** serves as the HTTP routing engine. Express v5 introduces native handling of asynchronous Promise rejections in middleware pipelines, eliminating uncaught asynchronous exceptions. 

In Project Dicey, Express is organized in a strictly decoupled, layered architecture:
- **Routes Layer:** Defines URI paths, HTTP verbs, and attaches middleware pipelines.
- **Middlewares Layer:** Enforces cross-cutting concerns including Zod schema payload validation, HttpOnly cookie extraction, JWT cryptographic verification, and Redis-backed rate limiting.
- **Controllers Layer:** Unmarshals requests, maps parameters to service calls, and formats standardized JSON API envelopes.
- **Services Layer:** Contains transactional business workflows, interacting with Redis and MongoDB.

## **2.4 Redis: In-Memory Key-Value Store, Pub/Sub, and Lua Scripting**

**Redis (Remote Dictionary Server v7+)** is the computational backbone of Project Dicey's high-speed state coordination.

### 2.4.1 Sub-Millisecond In-Memory Execution
Because game turns in Ludo occur in rapid succession, persisting every temporary roll or intermediate piece hop to relational or document disk storage creates I/O bottlenecks. Redis stores the active room documents directly in memory (Random Access Memory), providing sub-millisecond read and write latencies.

### 2.4.2 Atomic Lua Scripting for Concurrency
Standard Redis commands execute sequentially on a single thread. However, complex operations (e.g., verifying a room's revision, updating game state, refreshing key expirations, updating turn deadline sorted sets, and staging match outbox records) require multi-step operations. Redis allows executing multi-command transactions atomically through embedded **Lua 5.1 scripts**. By packaging state transitions into an atomic Lua script, Project Dicey eliminates race conditions without requiring slow distributed locking algorithms.

### 2.4.3 Redis Pub/Sub for Horizontal Scalability
Redis provides a built-in high-performance Publish/Subscribe (Pub/Sub) messaging bus. When an active room document commits on any API instance, a notification is published to the `dicey:realtime` channel. Every listening API instance receives the event and dispatches WebSocket frames to local clients subscribed to that room ID. This enables linear horizontal scaling of backend API servers behind a load balancer.

## **2.5 MongoDB: Document-Oriented Database for Durable Persistence**

While Redis is ideal for ephemeral, high-frequency active game states, durable persistence requires an ACID-compliant, document-oriented database. **MongoDB (Mongo Database v7+)** managed through **Mongoose (v9)** is employed for long-term storage of user identity credentials, security audits, and completed match history analytics.

MongoDB's flexible BSON (Binary JavaScript Object Notation) structure aligns naturally with rich domain objects. In Project Dicey, match records contain variable-length player arrays, individual final colors, placement ranks, and precise millisecond durations. Secondary compound indexes ensure high-speed querying for user match histories and statistical aggregations (wins, losses, win rates) without causing table scans.

## **2.6 The WebSocket Protocol (RFC 6455): Full-Duplex Real-Time Data Streaming**

Traditional HTTP request-response cycles introduce severe latency and overhead when broadcasting game events. Polling (short or long polling) floods servers with redundant TCP handshakes, TLS negotiations, and HTTP header parsing.

The **WebSocket Protocol (RFC 6455)** provides full-duplex, bidirectional communication channels over a single long-lived TCP connection. Following an initial HTTP Upgrade handshake, lightweight framing (2 to 10 bytes overhead per message) enables instantaneous, sub-10ms distribution of game state updates. 

Project Dicey employs an architectural separation: **WebSockets are strictly used for downstream server-to-client broadcasts and presence tracking**, while all state-changing mutations remain authenticated REST HTTP POST requests. This ensures idempotency, auditability, standard HTTP status codes, and protection against malformed socket injection.

## **2.7 Cryptographic Primitives: Bcrypt, SHA-256, and CSPRNG**

Security is embedded directly into the foundational primitives of the platform:
- **Bcrypt Password Hashing:** User passwords are encrypted using Bcrypt with a work factor (salt cost) of 12. Bcrypt incorporates a compute-intensive key derivation function that resists high-performance GPU and ASIC brute-force attacks.
- **SHA-256 (Secure Hash Algorithm 256-bit):** High-entropy verification tokens, password reset tokens, and WebSocket one-time connection tickets are hashed using SHA-256 before storage in Redis or MongoDB. This ensures that even in the unlikely event of an in-memory data dump, plaintext tokens cannot be retrieved by an attacker.
- **CSPRNG (Cryptographically Secure Pseudo-Random Number Generation):** Dice rolls and ticket entropy utilize Node.js `node:crypto` (`randomInt` and `randomBytes`), which draws entropy directly from the underlying operating system kernel pool (`/dev/urandom` on POSIX systems or `CryptGenRandom`/BCryptGenRandom on Windows). This mathematically guarantees that dice outcomes are non-deterministic, uniformly distributed (1 to 6), and impervious to seed-prediction attacks.

---

\newpage

# **CHAPTER 3: SYSTEM ARCHITECTURE AND HIGH-LEVEL DESIGN (HLD)**

## **3.1 Architectural Paradigm and Component Decoupling**

The backend architecture of Project Dicey is founded on the principle of **strict layer isolation and unidirectional dependency flow**. The system decomposes into five decoupled tiers:
1. **Network Ingress & Reverse Proxy Layer (Nginx):** Manages TLS termination, SSL certificates, static single-page application delivery, and upstream request routing to the API and WebSocket services.
2. **Transport & Routing Layer (Express & WebSocket Gateway):** Validates inbound HTTP/WS requests, verifies cryptographic credentials, applies rate limiting, and marshals requests into domain commands.
3. **Domain Business & Coordination Layer (`room.service`, `auth.service`, `match-history.service`):** Enforces business rules, coordinates transactions, interfaces with data stores, and orchestrates lifecycle events.
4. **Pure Deterministic Domain Engine (`game.engine`):** A functional, side-effect-free mathematical state machine containing the complete formal rules of Ludo.
5. **Persistence & Data Coordination Tier (Redis & MongoDB):** Redis coordinates active ephemeral states and distributed messaging; MongoDB provides ACID durability for historical records.

```
+---------------------------------------------------------------------------------------+
|                                      FIGURE 3.1                                       |
|                    HIGH-LEVEL BACKEND SYSTEM TOPOLOGY & DATA FLOW                     |
+---------------------------------------------------------------------------------------+

       [ Client Browser / Native App ]
                    |
                    | (HTTPS REST / WSS WebSocket)
                    v
       [ Nginx Reverse Proxy (Port 80/443) ]
                    |
                    +------------------------+
                    |                        |
                    | /api/v1/*              | /realtime (Upgrade)
                    v                        v
        [ Express REST API Engine ]   [ WebSocket Gateway ]
                    |                        ^
                    +-----------+------------+
                                |
             +------------------+------------------+
             |                                     |
             v                                     v
   [ Room & Auth Services ]              [ Pure Game Engine ]
             |                                     |
             | (Atomic Lua CAS / Pub-Sub)          | (Deterministic)
             v                                     |
    [( Redis In-Memory Store )] <------------------+
             |
             | (Transactional Outbox Flush Worker)
             v
    [( MongoDB Durable Store )]
```

```
+---------------------------------------------------------------------------------------+
|                                     TABLE 3.1                                         |
|                  DICEY BACKEND COMPONENTS & RESPONSIBILITIES                          |
+----------------------+--------------------------+-------------------------------------+
| Component Name       | Underlying Technology    | Primary System Responsibility       |
+----------------------+--------------------------+-------------------------------------+
| Nginx Gateway        | Nginx Engine v1.25       | TLS termination, proxying, rate cap |
| Express API          | Express v5 / TypeScript  | REST endpoints, JWT auth, middleware|
| WebSocket Gateway    | Node.js `ws` / RFC 6455  | Bidirectional push, presence ping   |
| Pure Game Engine     | TypeScript Functional    | Rules, coordinates, math, captures  |
| Distributed Store    | Redis v7+ In-Memory      | Active room CAS, Pub/Sub, Outbox    |
| Durable Store        | MongoDB v7+ Replica Set  | User accounts, completed matches    |
| Turn Timeout Worker  | Background Async Loop    | Autonomous turn expiry & auto-play  |
| Match History Worker | Background Async Loop    | Outbox flush & idempotent Mongo sync|
+----------------------+--------------------------+-------------------------------------+
```

## **3.2 System Component Topology & Data Flow**

The lifecycle of an active game turn operates across a strictly coordinated distributed write path:
1. **Client Intention Dispatch:** An authenticated player invokes `POST /api/v1/rooms/:roomId/roll` or `POST /api/v1/rooms/:roomId/moves`. The request payload includes the `expectedRevision` integer.
2. **Authentication & Rate Limiting:** The Express middleware pipeline verifies the HttpOnly access token cookie, verifies user account status in Redis cache, and evaluates the token bucket rate limiter.
3. **State Retrieval:** The `room.service` retrieves the active `RoomDocument` JSON from Redis (`dicey:room:<roomId>`).
4. **Invariant & Revision Verification:** The service confirms that the room status is `playing`, the requesting user is an active participant, and matches the turn owner.
5. **Pure Engine Transition:** The service invokes `rollDice()` or `moveToken()` in the pure `game.engine`. The engine verifies move legality, resolves captures, extra turns, or finish conditions, and emits an updated `GameState` plus a collection of domain events.
6. **Atomic Lua CAS Commit:** The service invokes the atomic Redis Lua script (`ROOM_CAS_SCRIPT`), passing the expected revision. Redis validates that the stored revision equals `expectedRevision`. If valid, it commits the new room JSON, increments revision, updates expiration, updates the turn deadline Sorted Set, and atomically writes the match history outbox (if the game finished).
7. **Cross-Instance Notification:** Upon successful CAS commit, the API publishes a message containing the full updated room document to the Redis Pub/Sub channel `dicey:realtime`.
8. **WebSocket Fanout:** Every connected backend instance receiving the Pub/Sub packet scans its local socket subscription tables and streams the updated snapshot to all players in that room.
9. **REST Acknowledgment:** The originating REST endpoint returns HTTP 200 OK with the committed room document.

## **3.3 State Machine and Game Lifecycle Formalism**

The lifecycle of a match is governed by a two-tiered hierarchical finite state machine: the outer **Room Lifecycle** and the inner **Game Engine Phase**.

```
+---------------------------------------------------------------------------------------+
|                                      FIGURE 3.2                                       |
|                    STATE DIAGRAM OF THE SERVER-AUTHORITATIVE ENGINE                   |
+---------------------------------------------------------------------------------------+

       [ Room Created: Status = WAITING ]
                    |
                    | (Host triggers Start with 2..4 players)
                    v
         [ Status = PLAYING, Phase = AWAITING_ROLL ] <-----------------+
                    |                                                  |
                    | (Current Player rolls Die via REST)              |
                    v                                                  |
        < Has Legal Moves with Rolled Value? >                         |
           /                               \                           |
          / (YES)                           \ (NO)                     |
         v                                   v                         |
  [ Phase = AWAITING_MOVE ]        < Was Value a Six? >                |
         |                            /             \                  |
         | (Player moves token)      / (YES)         \ (NO)            |
         v                          v                 v                |
  < Token Reached 57? >    [ Bonus Roll ]    [ Advance Turn ]          |
     /             \       (Reset Timer)     (Next Player)             |
    / (YES)         \ (NO)        |                 |                  |
   v                 v            +-----------------+                  |
< All 4 Home? >    < Extra Turn (Six / Capture / Finish)? >            |
   /        \                 /                       \                |
  / (YES)    \ (NO)          / (YES)                   \ (NO)          |
 v            v             v                           v              |
[ FINISHED ]  +-----> [ Bonus Roll ]             [ Advance Turn ]------+
                      (Reset Timer)              (Next Player)
```

The outer room status transitions sequentially:
- `waiting`: Lobby phase. Players join via six-character room codes. Host controls game parameters.
- `playing`: Active gameplay. The room is locked against new player enrollment. The pure game engine executes turns.
- `finished`: Terminal state. Winner is established. Room document is archived to Redis outbox, and MongoDB records are created.

## **3.4 Concurrency Control: Redis Lua Compare-And-Set (CAS) Mechanism**

In high-concurrency multiplayer environments, network latency and client retry mechanisms frequently trigger race conditions. For example, if a player's client experiences a network glitch and submits two identical roll requests within 50 milliseconds, a naive backend might execute two consecutive turns, corrupting game state.

Project Dicey resolves this using **Optimistic Concurrency Control with Compare-And-Set (CAS)** implemented via an atomic Redis Lua script:

```lua
-- ROOM_CAS_SCRIPT executed within Redis single-threaded runtime
local current = redis.call('GET', KEYS[1])
if not current then return -1 end

local decoded = cjson.decode(current)
-- Verify that the stored revision matches the expected revision
if tonumber(decoded.revision) ~= tonumber(ARGV[1]) then 
    return 0 -- CONFLICT: Another process already modified this state!
end

-- Atomically commit the updated room state and renew TTL
redis.call('SET', KEYS[1], ARGV[2], 'EX', ARGV[3])
redis.call('EXPIRE', KEYS[2], tonumber(ARGV[3]))

-- If the match is finished, atomically stage the match history record
if ARGV[4] ~= '' then
    redis.call('SET', KEYS[3], ARGV[4], 'EX', 2592000) -- 30-day outbox TTL
    redis.call('SADD', KEYS[4], ARGV[5])              -- Add to pending set
end

-- Update or remove the turn deadline from the Sorted Set
if ARGV[6] ~= '' then
    redis.call('ZADD', KEYS[5], tonumber(ARGV[6]), ARGV[5])
else
    redis.call('ZREM', KEYS[5], ARGV[5])
end

return 1 -- SUCCESS: Atomically committed
```

### Mathematical Invariants Guaranteed by the CAS Script:
1. **Safety:** If two transactions $T_1$ and $T_2$ attempt to update room $R$ at revision $k$, exactly one transaction will find $\text{revision} = k$ and succeed; the subsequent transaction will evaluate $\text{revision} \ne k$, immediately aborting with return code `0` and throwing an application-level `ConflictError (409)`.
2. **Atomicity:** The room state update, room-code TTL extension, match history outbox staging, and turn deadline indexing execute as a single atomic unit of work within Redis.

```
+---------------------------------------------------------------------------------------+
|                                      FIGURE 3.3                                       |
|                  SEQUENCE DIAGRAM: PLAYER MOVE WITH REDIS LUA CAS                     |
+---------------------------------------------------------------------------------------+

Client 1                Express API              Redis Engine           Client 2 (WS)
   |                         |                        |                       |
   |-- POST /moves (rev=5) ->|                        |                       |
   |   (Cookie Auth)         |-- GET dicey:room:123 ->|                       |
   |                         |<- Return JSON (rev=5) -|                       |
   |                         |                        |                       |
   |                         |-- [Pure Game Engine]   |                       |
   |                         |   Validate Move & Math |                       |
   |                         |   New Revision = 6     |                       |
   |                         |                        |                       |
   |                         |-- EVAL Lua CAS (rev=5)-|                       |
   |                         |   Verify rev==5        |                       |
   |                         |   Commit rev=6         |                       |
   |                         |<- Return 1 (Success) --|                       |
   |                         |                        |                       |
   |                         |-- PUBLISH realtime ---->                       |
   |                         |                        |-- Push room:updated ->|
   |<-- 200 OK (rev=6) ------|                                                |
```

## **3.5 Real-Time Communication Pipeline & Redis Pub/Sub Distribution**

To scale the real-time layer across multiple Node.js processes or container instances, the WebSocket gateway does not maintain inter-process socket references. Instead, communication relies on the **Redis Pub/Sub Bus Pattern**:

1. When a client establishes a WebSocket connection, it sends `{ "type": "room:subscribe", "roomId": "..." }`.
2. The local Node.js process checks room membership and registers the socket into an in-memory `Map<string, Set<WebSocket>>` indexed by `roomId`.
3. When any Node.js API instance commits a room change, it publishes the update to the channel `dicey:realtime`.
4. Every active Node.js server subscribes to `dicey:realtime` via a dedicated, persistent Redis connection. Upon receiving a broadcast, the instance checks its local connection map:
   $$\forall s \in \text{LocalSubscriptions}(\text{roomId}), \quad s.\text{send}(\text{payload})$$
5. This architecture completely decouples HTTP REST request handling from WebSocket connection locality. A client may be connected via WebSocket to Server A, while an opponent executes a move via REST on Server B; the update is delivered seamlessly across the Redis bus in under 5 milliseconds.

## **3.6 Fault Tolerance and Network Partition Handling**

Distributed systems must be designed for partial failure. The Dicey backend handles three critical failure scenarios:

### 3.6.1 Client Network Drop and Reconnection
If a player's cellular or Wi-Fi connection drops during an active game:
- The WebSocket connection closes, and the server removes the socket from the local active set.
- Redis presence key (`dicey:presence:<roomId>:<userId>`) expires automatically after 90 seconds unless refreshed by heartbeat.
- Upon regaining network connectivity, the client requests a fresh, single-use ticket via `POST /api/v1/realtime/ticket` and reconnects to `wss://.../realtime?ticket=<ticket>`.
- Upon resubscribing, the server immediately transmits a full `room:snapshot` containing the latest revision. The client replaces its stale view with the authoritative snapshot, achieving instantaneous, seamless recovery.

### 3.6.2 MongoDB Database Partition
If MongoDB experiences transient latency or downtime during a game:
- Active gameplay is completely unaffected because in-progress rooms live entirely within Redis.
- If a match finishes during a MongoDB outage, the atomic Lua script writes the completed record into the Redis durable outbox (`dicey:match-history:pending`).
- The asynchronous `flushPendingMatchHistory()` worker continuously retries the idempotent MongoDB upsert until the database reconnects. Zero match statistics are lost.

### 3.6.3 Redis Store Fail-Closed Policy
Because Redis maintains session tokens, rate limits, and authoritative game revisions, operating without Redis would compromise security and allow replay attacks. Consequently, the API implements a **Fail-Closed Strategy**: if Redis becomes unreachable, health probes (`/readyz`) immediately return HTTP 503 Service Unavailable, refusing all state mutations until consistency can be guaranteed.

---

\newpage

# **CHAPTER 4: DETAILED BACKEND DESIGN & SUBSYSTEM IMPLEMENTATION**

## **4.1 Authentication and Identity Management Subsystem**

The identity subsystem is implemented across `auth.controller.ts`, `auth.service.ts`, `auth.model.ts`, and associated security utilities. It enforces an enterprise-grade, zero-trust authentication architecture.

```
+---------------------------------------------------------------------------------------+
|                                      FIGURE 4.1                                       |
|               DUAL-TOKEN JWT AUTHENTICATION & REFRESH ROTATION FLOW                   |
+---------------------------------------------------------------------------------------+

Client Browser                          Express API Backend                     Redis Key-Store
      |                                          |                                     |
      |-- POST /auth/login (email, pass) ------->|                                     |
      |                                          |-- Verify Bcrypt Hash (Cost 12)      |
      |                                          |-- Generate Access JWT (15 min)      |
      |                                          |-- Generate Refresh Token (7 days)   |
      |                                          |-- Save Session Family ------------->|
      |<-- Set-Cookie: accessToken (HttpOnly) ---|                                     |
      |<-- Set-Cookie: refreshToken (HttpOnly) --|                                     |
      |                                          |                                     |
      |   [ ... 15 Minutes Elapse (Access Token Expires) ... ]                         |
      |                                          |                                     |
      |-- POST /auth/refresh-token ------------->|                                     |
      |   (Presents Refresh Token Cookie)        |-- Validate Refresh Token in Redis ->|
      |                                          |<-- Valid (Not Reused) --------------|
      |                                          |-- Revoke Old Refresh Token -------->|
      |                                          |-- Issue New Rotated Refresh Token ->|
      |                                          |-- Issue New 15-min Access Token     |
      |<-- Set-Cookie: new accessToken ----------|                                     |
      |<-- Set-Cookie: new refreshToken ---------|                                     |
```

### 4.1.1 Dual-Token Architecture with Cryptographic Rotation
Rather than maintaining long-lived access tokens that cannot be revoked without database hits, Dicey utilizes a dual-token strategy:
- **Access Token:** Short-lived (15 minutes), signed using JSON Web Signature (HMAC SHA-256). It contains the user's UUID, email, and role. It is verified statelessly by API middlewares.
- **Refresh Token:** Long-lived (7 days), stored as a secure random cryptographic hex string. It is bound to a specific session family in Redis.
- **Single-Use Rotation & Reuse Detection:** Every time `/auth/refresh-token` is invoked, the presented refresh token is immediately invalidated, and a newly minted refresh token is issued. If a revoked refresh token is presented a second time (indicating an attacker intercepted and replayed an older token), the system flags a **Token Reuse Breach** and instantly revokes the entire user session family across all devices.

### 4.1.2 Cookie Hardening and XSS Shielding
Both tokens are transmitted exclusively via HTTP response headers using `Set-Cookie` with the following security flags:
- `HttpOnly = true`: Prevents client-side JavaScript (e.g., `document.cookie`) from accessing tokens, completely mitigating Cross-Site Scripting (XSS) credential theft.
- `SameSite = Lax`: Prevents the browser from transmitting cookies on cross-origin requests, mitigating Cross-Site Request Forgery (CSRF).
- `Secure = true` (in production): Enforces transmission exclusively over Transport Layer Security (TLS/HTTPS).
- `Path = /api/v1/auth`: Restricts refresh cookie transmission only to authentication endpoints, minimizing unnecessary network exposure.

## **4.2 Room Management & Lobby Coordination Subsystem**

The room management subsystem (`room.service.ts`) orchestrates match discovery, player seating, color assignment, and match initialization.

### 4.2.1 Invite Code Generation and Fast Indexing
When a user creates a room via `POST /api/v1/rooms`, the server:
1. Generates a cryptographically strong UUID for internal identification (`roomId`).
2. Generates an alphanumeric six-character room code using `randomBytes` (e.g., `K9X2P4`), filtering out ambiguous characters.
3. Maps the code to the room ID in Redis via the key `dicey:room-code:<code>` with a 24-hour TTL.
4. When other players join via `POST /api/v1/rooms/join`, Redis performs an $O(1)$ lookup from the code to resolve the authoritative room document.

### 4.2.2 Deterministic Seating and Color Allocation
Ludo supports 2 to 4 players. Seats and colors (`red`, `green`, `yellow`, `blue`) are allocated deterministically based on entry sequence:
- Player 1 (Host): Seat 0 $\to$ `red`
- Player 2: Seat 1 $\to$ `green`
- Player 3: Seat 2 $\to$ `yellow`
- Player 4: Seat 3 $\to$ `blue`

If a player leaves during the `waiting` phase, seat allocations are reorganized. If the host leaves, ownership is transferred to the next seated player. Once the host triggers `POST /rooms/:roomId/start`, the room status transitions to `playing`, locking player membership permanently.

## **4.3 Pure Server-Authoritative Ludo Game Engine**

The Ludo game engine (`game.engine.ts`) is the mathematical core of the platform. Designed as a **pure functional module**, it contains zero database calls, zero network operations, and zero mutable external state. Given a current `GameState` and a player action, it deterministically computes the subsequent `GameState` and an array of `GameEvent` domain notifications.

```
+---------------------------------------------------------------------------------------+
|                                      TABLE 4.1                                        |
|                     LUDO BOARD COORDINATE SYSTEM & TRACK OFFSETS                      |
+-------------------+-------------------+--------------------+--------------------------+
| Player Color      | Start Cell Offset | Entry to Home Lane | Final Home Cell Progress |
+-------------------+-------------------+--------------------+--------------------------+
| Red               | Cell 0            | Progress 50        | Progress 56              |
| Green             | Cell 13           | Progress 50        | Progress 56              |
| Yellow            | Cell 26           | Progress 50        | Progress 56              |
| Blue              | Cell 39           | Progress 50        | Progress 56              |
+-------------------+-------------------+--------------------+--------------------------+
```

```
+---------------------------------------------------------------------------------------+
|                                      FIGURE 4.2                                       |
|             52-CELL SHARED TRACK & 5-CELL HOME-LANE COORDINATE MAPPING                |
+---------------------------------------------------------------------------------------+

  Yard (-1) ===(Roll 6)===> Start Offset (0..51) 
                                 |
                                 v
     [ Outer Circuit: Progress 0 to 50 (51 Total Outer Track Steps) ]
                                 |
                                 v
     [ Colored Home Lane: Progress 51 to 55 (5 Protected Cells) ]
                                 |
                                 v
     [ Finished Cell: Progress 56 (Exact Roll Required) ]
```

### 4.3.1 Mathematical Track Modeling
The Ludo board consists of:
- A shared outer circuit of 52 perimeter cells (indexed $0$ to $51$).
- A private 5-cell home lane for each color.
- A final home destination cell (index $56$).

Each token's position is tracked via a localized integer:
$$\text{progress} \in \{-1\} \cup [0, 56]$$
where:
- $\text{progress} = -1$: Token is situated in the private Yard.
- $\text{progress} \in [0, 50]$: Token is navigating the shared 52-cell track.
- $\text{progress} \in [51, 55]$: Token has turned into its colored private home lane.
- $\text{progress} = 56$: Token has completed the course and is finished.

The global cell position on the shared circuit for any player of color $C$ with offset $\Omega(C)$ is given by the modular arithmetic function:
$$\text{GlobalCell}(\text{progress}) = (\Omega(C) + \text{progress}) \pmod{52}$$

### 4.3.2 Comprehensive Tournament Rule Invariants
The engine strictly enforces international tournament standard rules:
1. **Yard Departure:** A token can transition from $-1$ to $0$ if and only if the rolled die value is strictly equal to $6$.
2. **Three Consecutive Sixes Forfeit:** If a player rolls a six three times consecutively in a single turn, the third six is penalized: all moves from that roll are forfeited, and the turn automatically passes to the next player.
3. **Blockade Navigation:** When two or more tokens of the same opponent occupy an identical cell on the shared outer track, they form a **Blockade**. No token can leap over or land upon a blockade. The engine evaluates every intermediate step along the token's trajectory:
   $$\forall p \in [\text{from} + 1, \text{to}], \quad \text{Occupants}(\text{GlobalCell}(p)) < 2$$
4. **Safe Cells:** Specific cells ($[0, 8, 13, 21, 26, 34, 39, 47]$) are permanently designated as Safe Cells (star markers and colored start squares). Opponent tokens occupying a safe cell cannot be captured, and blockades cannot be formed on safe cells.
5. **Captures and Banishment:** If token $T_A$ lands on a non-safe cell occupied by exactly one opponent token $T_B$, $T_B$ is captured, reset to $\text{progress} = -1$ (banished to yard), and the capturing player is awarded an immediate bonus roll.
6. **Exact Finish Requirement:** To reach the final destination ($56$), a token requires an exact roll. If $\text{progress} + \text{diceValue} > 56$, the move is mathematically illegal.
7. **Victory Condition:** When all four tokens of a player reach $\text{progress} = 56$, that player finishes the match. The game records their `finishRank`, and when at most one active player remains, the match enters the `finished` state.

```
+---------------------------------------------------------------------------------------+
|                                      TABLE 4.2                                        |
|                       LUDO ENGINE RULE PROFILE CONFIGURATION                          |
+---------------------------+---------------------+-------------------------------------+
| Rule Property             | Standard Config     | Engine Behavioral Enforcement       |
+---------------------------+---------------------+-------------------------------------+
| `safeCells`               | [0,8,13,21,26,34..] | Immunizes tokens from capture       |
| `homeLaneLength`          | 5 cells             | Enforces private home corridor      |
| `extraTurnOnSix`          | Enabled (true)      | Grants another roll upon rolling 6  |
| `extraTurnOnCapture`      | Enabled (true)      | Grants bonus roll upon capture      |
| `extraTurnOnFinish`       | Enabled (true)      | Grants bonus roll when token homes  |
| `threeSixesForfeit`       | Enabled (true)      | Forfeits 3rd consecutive six roll   |
| `turnTimeoutSeconds`      | 30 seconds          | Autonomous turn expiration deadline |
| `maxConsecutiveTimeouts`  | 3 timeouts          | Forfeits player after 3 AFK turns   |
+---------------------------+---------------------+-------------------------------------+
```

## **4.4 Automated Turn Deadline & Timeout Subsystem**

A notorious flaw in web gaming backends is the "AFK (Away From Keyboard) Stalling" problem, where an inactive player abandons the game, holding the turn indefinitely.

Project Dicey solves this with a fully autonomous **Turn Deadline Subsystem** powered by Redis Sorted Sets (`ZSET`):

1. **Deadline Scheduling:** Whenever a turn begins or advances, the server computes the absolute expiration epoch timestamp:
   $$\text{DeadlineMs} = \text{CurrentEpochMs} + (\text{turnTimeoutSeconds} \times 1000)$$
2. **Sorted Set Registration:** In the atomic Lua CAS script, Redis registers the room in the Sorted Set `dicey:room:turn-deadlines`, using $\text{DeadlineMs}$ as the score:
   $$\text{ZADD } \text{dicey:room:turn-deadlines } \text{DeadlineMs } \text{roomId}$$
3. **Decentralized Background Poller:** A persistent Node.js worker loop (`startTurnTimeoutWorker`) polls Redis every 1,000 milliseconds:
   ```typescript
   const expiredRooms = await redisClient.zRangeByScore(
       'dicey:room:turn-deadlines', 0, Date.now(), { LIMIT: { offset: 0, count: 20 } }
   );
   ```
4. **Auto-Execution of Timeout Rules:** For every expired room, the worker loads the room, verifies that the turn has indeed lapsed, and executes `handleTurnTimeout()`:
   - If the player is in `awaiting_move` phase and has legal moves, the engine automatically moves their furthest or first legal token.
   - If in `awaiting_roll` phase or no legal moves exist, the turn passes to the next player.
   - The player's `consecutiveTimeouts` counter is incremented. If it reaches 3, the player is automatically forfeited.
   - The updated room is committed via the atomic CAS script and broadcast across the WebSocket mesh.

Because turn expiration is indexed globally in Redis, this system is completely resilient to individual server restarts and requires zero client intervention.

## **4.5 Real-Time WebSocket Gateway & Ticket Handshake Protocol**

The WebSocket gateway (`websocket.server.ts`, `websocket.auth.ts`) handles bidirectional streaming with zero credential leakage.

```
+---------------------------------------------------------------------------------------+
|                                      FIGURE 4.3                                       |
|                    REAL-TIME WEBSOCKET TICKET HANDSHAKE SEQUENCE                      |
+---------------------------------------------------------------------------------------+

Browser Client                      Express REST API                Redis Store       WebSocket Gateway
      |                                     |                            |                   |
      |-- POST /api/v1/realtime/ticket ---->|                            |                   |
      |   (Presents HttpOnly Access Cookie) |-- Generate 32-byte Hex     |                   |
      |                                     |-- SHA-256 Hash Ticket      |                   |
      |                                     |-- SET ticket:<hash> userId |                   |
      |                                     |   (TTL = 30 seconds) ----->|                   |
      |<-- Return Plaintext Ticket String --|                            |                   |
      |                                                                  |                   |
      |-- GET /realtime?ticket=<ticket> (WebSocket Upgrade Request) ------------------------>|
      |                                                                  |                   |-- Extract Ticket
      |                                                                  |                   |-- Compute SHA-256
      |                                                                  |<-- GET & DEL -----|-- Atomic Pop
      |                                                                  |    (Single Use)   |
      |<-- HTTP 101 Switching Protocols (Connection Established) ----------------------------|
      |                                                                                      |
      |-- Send: { "type": "room:subscribe", "roomId": "..." } ------------------------------>|
      |                                                                                      |-- Check Membership
      |<-- Send: { "type": "room:subscribed" } ----------------------------------------------|
      |<-- Send: { "type": "room:snapshot", "room": { ... } } -------------------------------|
```

### 4.5.1 The Danger of Query Parameter JWTs
Standard WebSockets in web browsers do not support custom HTTP headers (such as `Authorization: Bearer <JWT>`) during the initial upgrade handshake. Many naive applications circumvent this by passing the raw JWT in the URL query string (`wss://api.com/realtime?token=ey...`). This is a critical security vulnerability: query parameters are permanently recorded in plaintext in Nginx access logs, load balancer telemetry, browser histories, and proxy caches.

### 4.5.2 Cryptographic One-Time Ticket Architecture
Project Dicey completely eliminates this vulnerability:
1. The authenticated client invokes `POST /api/v1/realtime/ticket` over standard HTTPS.
2. The server generates 32 bytes of cryptographically secure random entropy using `randomBytes(32).toString('hex')`.
3. The server computes the SHA-256 digest of this ticket and stores it in Redis:
   $$\text{SET } \text{realtime:ticket:} + \text{SHA256}(\text{ticket}) \to \text{userId} \quad (\text{EX } 30)$$
4. The client connects to `/realtime?ticket=<plaintext_ticket>`.
5. During the HTTP Upgrade event, the server hashes the supplied parameter, retrieves the associated `userId`, and **immediately deletes the key** via an atomic Redis transaction.
6. The ticket expires in 30 seconds, can only be consumed once, and if leaked in logs, cannot be reused to forge a session.

### 4.5.3 Connection Caps and Heartbeat Lifecycles
To protect server resources, the gateway enforces:
- **Connection Caps:** A maximum of 5 concurrent WebSocket connections per user ID.
- **Heartbeat & Idle Reaping:** The server expects a JSON ping (`{ "type": "ping" }`) every 30 seconds. If a connection remains silent for 75 seconds without sending ping or application frames, the socket is terminated server-side with code `1001 (Going Away)`.

## **4.6 Match History & Transactional Outbox Worker**

Guaranteeing eventual consistency between high-speed Redis active states and durable MongoDB storage is accomplished via the **Transactional Outbox Pattern** (`match-history.service.ts`).

```
+---------------------------------------------------------------------------------------+
|                                      FIGURE 4.4                                       |
|                  TRANSACTIONAL OUTBOX PATTERN FOR MATCH DURABILITY                    |
+---------------------------------------------------------------------------------------+

[ Active Match Finishes ]
           |
           v
[ Redis Lua CAS Script ] ===(Atomically Writes)===> [ Redis Pending Outbox Set ]
           |                                         (dicey:match-history:pending)
           |                                                      |
           +----------------------------------+                   |
                                              |                   |
                                              v                   v
                                     [ Background Worker: flushPendingMatchHistory() ]
                                              |
                                              |-- Read Pending Record
                                              |-- Idempotent Upsert into MongoDB
                                              |-- On Success: SREM from Outbox
                                              v
                                   [( MongoDB: MatchHistory )]
```

### 4.6.1 The Dual-Store Consistency Challenge
When a game reaches a conclusion, two operations must occur:
1. The Redis active room state must transition to `finished`.
2. A match summary record must be stored durably in MongoDB for historical stats.

If an application writes to Redis and subsequently crashes before writing to MongoDB, the match record is lost forever. Conversely, if it writes to MongoDB first and fails before Redis commits, the game engine remains stuck in an uncommitted state.

### 4.6.2 Implementation of the Redis Outbox
Dicey solves this atomically:
1. The Redis Lua script commits both the finished room document and the structured match record into a Redis outbox set:
   ```lua
   redis.call('SET', 'dicey:match-history:pending:' .. roomId, historyJson, 'EX', 2592000)
   redis.call('SADD', 'dicey:match-history:pending', roomId)
   ```
2. The `startMatchHistoryWorker` background poller scans the pending set at regular intervals.
3. For each pending room, it performs an **idempotent upsert** in MongoDB:
   ```typescript
   await MatchHistory.updateOne(
       { roomId: record.roomId },
       { $setOnInsert: record },
       { upsert: true }
   );
   ```
4. Once MongoDB confirms receipt, the record is removed from the Redis pending set. If MongoDB is temporarily offline, the record remains securely buffered in Redis for up to 30 days, guaranteeing **at-least-once delivery and zero data loss**.

---

\newpage

# **CHAPTER 5: DATABASE MODELING AND KEY-SPACE ARCHITECTURE**

## **5.1 MongoDB Document Schemas and Compound Indexing**

MongoDB durably persists user accounts, credential security metadata, and immutable completed match records.

```
+---------------------------------------------------------------------------------------+
|                                      FIGURE 5.1                                       |
|                     MONGODB COLLECTIONS & SCHEMA RELATIONSHIPS                        |
+---------------------------------------------------------------------------------------+

   +------------------------------------+        +------------------------------------+
   |         Collection: users          |        |      Collection: matchhistories    |
   +------------------------------------+        +------------------------------------+
   | _id: ObjectId                      |<---+   | _id: ObjectId                      |
   | email: String (Unique, Lowercase)  |    |   | roomId: String (Unique, Indexed)   |
   | passwordHash: String (Bcrypt)      |    +---| ownerId: String                    |
   | name: String (Trimmed)             |    |   | winnerId: String                   |
   | role: "user" | "admin"             |    |   | players: Array [                   |
   | isVerified: Boolean                |    |   |   { userId, name, color }          |
   | isActive: Boolean                  |    |   | ]                                  |
   | passwordChangedAt: Date            |    |   | startedAt: Date                    |
   | lastLoginAt: Date                  |    |   | completedAt: Date                  |
   | createdAt: Date                    |    |   | durationMs: Number                 |
   | updatedAt: Date                    |    |   | createdAt, updatedAt: Date         |
   +------------------------------------+    |   +------------------------------------+
                                             |
                                             +--- Indexed on players.userId & winnerId
```

### 5.1.1 The User Collection (`UserSchema`)
The user schema encapsulates identity, authorization, and cryptographic timestamps:
- `email`: Normalized lowercase string, indexed uniquely to prevent duplicate account registrations.
- `passwordHash`: Salted Bcrypt hash (length 60 characters). Explicitly marked with `{ select: false }` to prevent accidental inclusion in JSON serialization or queries.
- `passwordChangedAt`: Timestamp used to invalidate existing JWT access tokens issued prior to a password reset.
- `role`: Role-Based Access Control string (`user` or `admin`).

### 5.1.2 The MatchHistory Collection (`MatchHistorySchema`)
The match history schema stores completed game summaries:
- `roomId`: String containing the unique UUID of the room, marked with `{ unique: true, index: true }`.
- `players`: An array of sub-documents capturing snapshot metadata at the moment of game completion: `{ userId: String, name: String, color: String }`.
- `winnerId`: String matching the UUID of the victorious player.
- `durationMs`: Total duration of the game in milliseconds ($\text{completedAt} - \text{startedAt}$).

### 5.1.3 Strategic Secondary Indexing
To support sub-millisecond retrieval of player statistics and paginated match histories, MongoDB utilizes specialized compound indexes:
```typescript
// Optimizes user match history pagination: GET /matches/history?page=1&limit=10
MatchHistorySchema.index({ 'players.userId': 1, completedAt: -1 });

// Optimizes user win-rate and victory aggregations: GET /matches/stats
MatchHistorySchema.index({ winnerId: 1 });
```

## **5.2 Redis In-Memory Key-Space Layout and Data Structures**

Redis organizes ephemeral state, locks, and messaging channels into distinct, standardized key namespaces:

```
+---------------------------------------------------------------------------------------+
|                                      TABLE 5.1                                        |
|                 REDIS KEY-SPACE FAMILIES, TYPES, AND EXPIRATION POLICIES              |
+------------------------------+------------+---------+---------------------------------+
| Redis Key Pattern            | Data Type  | TTL     | Architectural Purpose           |
+------------------------------+------------+---------+---------------------------------+
| `dicey:room:<roomId>`        | String/JSON| 24 Hours| Authoritative active room state |
| `dicey:room-code:<code>`     | String     | 24 Hours| Room code to UUID resolution    |
| `dicey:room:turn-deadlines`  | Sorted Set | None    | Global turn timeout timestamps  |
| `dicey:presence:<rId>:<uId>` | Set        | 90 Sec  | Active socket connection IDs    |
| `dicey:match-history:pending`| Set        | 30 Days | Set of completed room IDs       |
| `dicey:match-history:p:<rId>`| String/JSON| 30 Days | Staged match history payload    |
| `realtime:ticket:<sha256>`   | String     | 30 Sec  | One-time WebSocket auth tickets |
| `auth:refresh:<userId>:<fam>`| String     | 7 Days  | Active refresh token sessions   |
| `auth:blacklist:<jti>`       | String     | TokenExp| Revoked access token blacklist  |
| `ratelimit:<ip>:<route>`     | String/Int | Window  | Sliding window request counters |
| `dicey:realtime`             | Pub/Sub    | N/A     | Cross-instance broadcast channel|
+------------------------------+------------+---------+---------------------------------+
```

## **5.3 Data Lifecycle, Durability Windows, and Eviction Policies**

To maintain high memory efficiency and prevent unbounded RAM growth on production servers, data persistence adheres to strict lifecycle policies:
1. **Active Game Eviction:** Active and waiting rooms carry an absolute TTL of 24 hours (`86,400 seconds`). If a game is abandoned, Redis automatically reaps the room document, reclaiming memory without requiring manual administrative sweeps.
2. **Presence Heartbeats:** Presence keys expire after 90 seconds. Every incoming client `{ "type": "ping" }` refreshes the key with `EX 90`. If a client terminates abnormally, its presence automatically dissipates within 90 seconds.
3. **Redis Persistence Settings:** In production, Redis operates with **Append-Only File (AOF)** persistence set to `appendfsync everysec`, combined with periodic **RDB (Redis Database Backup)** snapshots. This provides an optimal compromise between write throughput and disaster recovery, ensuring that even under sudden server power loss, at most one second of ephemeral state is exposed.

---

\newpage

# **CHAPTER 6: RESTFUL API AND WEBSOCKET PROTOCOL SPECIFICATIONS**

## **6.1 Authentication and Session Endpoints**

All REST endpoints reside under the base path `/api/v1` and communicate via JSON request and response envelopes adhering to standard HTTP semantics.

```
+---------------------------------------------------------------------------------------+
|                                      TABLE 6.1                                        |
|                     AUTHENTICATION SUBSYSTEM API SPECIFICATIONS                       |
+--------------------------------+--------+------------------+--------------------------+
| Endpoint URI                   | Method | Access Level     | Primary Operation        |
+--------------------------------+--------+------------------+--------------------------+
| `/api/v1/auth/register`        | POST   | Public           | Register new user account|
| `/api/v1/auth/verify-email`    | POST   | Public           | Verify email address     |
| `/api/v1/auth/login`           | POST   | Public           | Authenticate & set cookie|
| `/api/v1/auth/refresh-token`   | POST   | Public (Cookie)  | Rotate refresh session   |
| `/api/v1/auth/logout`          | POST   | Authenticated    | Revoke current session   |
| `/api/v1/auth/logout-all`      | POST   | Authenticated    | Revoke all active devices|
| `/api/v1/auth/forgot-password` | POST   | Public           | Request reset email link |
| `/api/v1/auth/reset-password`  | POST   | Public           | Reset password with token|
| `/api/v1/auth/me`              | GET    | Authenticated    | Fetch current profile    |
| `/api/v1/auth/me`              | PATCH  | Authenticated    | Update profile details   |
+--------------------------------+--------+------------------+--------------------------+
```

### Standardized JSON Response Envelopes
Every API response returns a consistent structure:
```json
// Success Response (HTTP 200 / 201)
{
  "success": true,
  "data": { ... },
  "message": "Operation completed successfully."
}

// Error Response (HTTP 400 / 401 / 403 / 404 / 409 / 500)
{
  "success": false,
  "error": {
    "code": "INVALID_REVISION_CONFLICT",
    "message": "Room state revision mismatch. Please resync."
  }
}
```

## **6.2 Room Lifecycle and Gameplay Endpoints**

Game mutations are strictly processed via POST verbs and require an `expectedRevision` payload parameter to maintain optimistic concurrency control.

```
+---------------------------------------------------------------------------------------+
|                                      TABLE 6.2                                        |
|                   ROOM & GAMEPLAY SUBSYSTEM API SPECIFICATIONS                        |
+--------------------------------+--------+------------------+--------------------------+
| Endpoint URI                   | Method | Request Body     | Description              |
+--------------------------------+--------+------------------+--------------------------+
| `/api/v1/rooms`                | POST   | `{ maxPlayers }` | Create new game lobby    |
| `/api/v1/rooms/join`           | POST   | `{ code }`       | Join lobby via 6-char code|
| `/api/v1/rooms/:roomId`        | GET    | None             | Fetch full room snapshot |
| `/api/v1/rooms/:roomId/start`  | POST   | None             | Host starts match        |
| `/api/v1/rooms/:roomId/roll`   | POST   | `{ expectedRev }`| Server rolls die         |
| `/api/v1/rooms/:roomId/moves`  | POST   | `{ expRev, tok }`| Move specified token     |
| `/api/v1/rooms/:roomId/timeout`| POST   | `{ expectedRev }`| Trigger turn timeout     |
| `/api/v1/rooms/:roomId/leave`  | POST   | None             | Leave lobby or forfeit   |
+--------------------------------+--------+------------------+--------------------------+
```

## **6.3 Match Analytics and User Statistics Endpoints**

- `GET /api/v1/matches/history?page=1&limit=10`: Returns a paginated list of completed matches involving the authenticated user, populated from MongoDB with player details, colors, duration, and victory outcome.
- `GET /api/v1/matches/stats`: Aggregates the player's historical records to calculate `totalMatches`, `wins`, `losses`, and `winPercentage`.

## **6.4 Realtime Ticket and WebSocket Bidirectional Framing**

### 6.4.1 Ticket Generation Endpoint
- `POST /api/v1/realtime/ticket`: Requires a valid access token cookie. Returns:
  ```json
  {
    "success": true,
    "data": {
      "ticket": "c8a37df4b9e248a3915bc678e24fa2b109341ef9420b9856a9e1029c",
      "expiresInSeconds": 30
    }
  }
  ```

### 6.4.2 WebSocket Message Protocol
WebSocket communication operates via JSON text frames adhering to standard message types:

```
+---------------------------------------------------------------------------------------+
|                                      TABLE 6.3                                        |
|                   WEBSOCKET APPLICATION MESSAGE FRAMING                               |
+------------------+-----------+--------------------------------------------------------+
| Message Type     | Direction | Payload Schema & Purpose                               |
+------------------+-----------+--------------------------------------------------------+
| `ping`           | C -> S    | `{ "type": "ping" }` (Heartbeat ping)                  |
| `pong`           | S -> C    | `{ "type": "pong" }` (Heartbeat response)              |
| `room:subscribe` | C -> S    | `{ "type": "room:subscribe", "roomId": "..." }`        |
| `room:subscribed`| S -> C    | `{ "type": "room:subscribed", "roomId": "..." }`       |
| `room:snapshot`  | S -> C    | `{ "type": "room:snapshot", "room": { ... } }`         |
| `room:updated`   | S -> C    | `{ "type": "room:updated", "revision": 7, "room":.. }` |
| `room:presence`  | S -> C    | `{ "type": "room:presence", "userId": .., "online":..}`|
| `error`          | S -> C    | `{ "type": "error", "code": "..", "message": ".." }`   |
+------------------+-----------+--------------------------------------------------------+
```

---

\newpage

# **CHAPTER 7: SECURITY ENGINEERING AND THREAT MITIGATION**

## **7.1 Cross-Site Scripting (XSS) and Cross-Site Request Forgery (CSRF) Mitigation**

In browser-based distributed applications, credential theft and unauthorized request forgery are primary attack vectors. Project Dicey implements strict defensive controls:

```
+---------------------------------------------------------------------------------------+
|                                      TABLE 7.1                                        |
|                 THREAT VECTOR MATRIX & IMPLEMENTED SECURITY CONTROLS                  |
+--------------------------+-----------------------+------------------------------------+
| Threat Vector            | Vulnerability Impact  | Implemented Technical Mitigation   |
+--------------------------+-----------------------+------------------------------------+
| Cross-Site Scripting     | Token theft via JS    | HttpOnly cookies; zero token access|
| Cross-Site Request Forge | Unauthorized requests | SameSite=Lax, Origin verification  |
| Brute-Force Password     | Account compromise    | Bcrypt (Cost 12), IP rate limiting |
| Dice Seed Manipulation   | Unfair game outcomes  | CSPRNG `node:crypto.randomInt`     |
| WebSocket URL Sniffing   | Credential leakage    | One-time 30s SHA-256 hashed ticket |
| Concurrent Action Races  | State desync / hacks  | Atomic Redis Lua CAS script        |
| DDoS / Connection Flood  | Server OOM exhaustion | Connection caps (max 5) & rate lim |
+--------------------------+-----------------------+------------------------------------+
```

1. **Complete Immunity to Local Storage Scraping:** Access and refresh tokens are strictly held in `HttpOnly` cookies. Even if an attacker were to identify an XSS vulnerability in third-party client dependencies, malicious JavaScript cannot read, export, or transmit the session tokens.
2. **Fetch Metadata & Origin Verification:** The Express security middleware inspects `Origin` and `Sec-Fetch-Site` HTTP headers on all state-mutating requests (`POST`, `PATCH`, `DELETE`). Cross-origin submissions originating from untrusted domains are rejected before reaching controller logic.

## **7.2 Distributed Denial of Service (DDoS) and Sliding Window Rate Limiting**

To protect server CPU and database connections against denial-of-service floods, rate limiting is applied across multiple architectural tiers:
- **Nginx Ingress Limit:** Nginx enforces connection limits (`limit_conn_zone`) and request rate caps (`limit_req_zone`) at the network boundary.
- **Redis Sliding-Window Rate Limiter:** An application-level Express middleware enforces fine-grained rate limits using Redis integer counters with sliding expiration windows:
  - Authentication endpoints (`/auth/login`, `/auth/register`): Maximum 10 requests per minute per IP address.
  - Room action endpoints (`/rooms/:roomId/roll`, `/moves`): Maximum 60 requests per minute per user ID.
  - WebSocket ticket generation: Maximum 20 tickets per minute per user ID.

## **7.3 Cryptographic Randomness and Anti-Cheat Enforcement**

In games of chance, pseudo-random number generator (PRNG) predictability is a severe vulnerability. The standard JavaScript `Math.random()` algorithm (typically an implementation of xoshiro128** or XorShift128+) is **not cryptographically secure**: by observing a sequence of approximately 50 consecutive values, an attacker can reconstruct the internal PRNG state and accurately predict all future dice rolls.

Project Dicey completely eradicates this vulnerability:
```typescript
import { randomInt } from 'node:crypto';

// Generates an unbiased integer n where 1 <= n <= 6
export const rollSecureDice = (): number => {
    return randomInt(1, 7);
};
```
Node.js `crypto.randomInt` draws high-entropy randomness directly from OS-level cryptographic entropy pools (such as the Linux kernel CSPRNG `/dev/urandom` or Windows `CryptGenRandom`). The generated numbers are statistically uniform, cryptographically unpredictable, and impossible to forecast from previous outcomes.

## **7.4 Input Sanitization, Schema Validation with Zod, and Error Shielding**

All inbound request payloads undergo strict schema validation using **Zod** before reaching service routines. 

### Zod Schema Compilation
```typescript
export const RegisterSchema = z.object({
  name: z.string().trim().min(2).max(50),
  email: z.string().trim().email().toLowerCase(),
  password: z.string().min(8).max(100)
    .regex(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/, {
      message: 'Password must contain uppercase, lowercase, and numbers'
    }),
});
```
If a payload contains illegal types, extra unexpected fields, or malformed strings, Zod immediately halts execution, returning HTTP 400 Bad Request with precise structural error diagnostics.

### Error Shielding
In production environments, unhandled exceptions and database stack traces are strictly filtered out by the central error middleware (`auth.errors.ts`). Clients receive generic, structured error envelopes with unique request correlation IDs, preventing internal schema or infrastructure leakage.

---

\newpage

# **CHAPTER 8: VERIFICATION, TESTING, AND QUALITY ASSURANCE**

## **8.1 Testing Strategy and Test Pyramid**

Quality assurance follows a rigorous testing pyramid consisting of:
1. **Unit Tests:** Verifying pure mathematical rules, coordinate calculations, and edge cases in the game engine without network or database dependencies.
2. **Integration Tests:** Verifying service interactions with real in-memory Redis and MongoDB instances.
3. **End-to-End (E2E) Tests:** Simulating multi-user HTTP sessions, cookie exchanges, WebSocket handshakes, and concurrent race conditions.

```
+---------------------------------------------------------------------------------------+
|                                      TABLE 8.1                                        |
|                     AUTOMATED TEST SUITE SUMMARY & COVERAGE                           |
+-----------------------+-------------------------+-------------+-----------------------+
| Test Suite File       | Test Focus & Scope      | Assertions  | Execution Status      |
+-----------------------+-------------------------+-------------+-----------------------+
| `game.engine.test.ts` | Pure rules, blockades   | 85 tests    | 100% Passed           |
| `auth.unit.test.ts`   | Token crypto, hashing   | 42 tests    | 100% Passed           |
| `auth.e2e.test.ts`    | Register, login, cookie | 64 tests    | 100% Passed           |
| `room.e2e.test.ts`    | Multi-player CAS races  | 38 tests    | 100% Passed           |
+-----------------------+-------------------------+-------------+-----------------------+
```

## **8.2 Pure Engine Unit Testing**

The test file `game.engine.test.ts` executes exhaustive deterministic test cases against the pure game engine:
- **Board Coordinate Transformations:** Asserts that each color enters the shared circuit at its designated offset (Red: 0, Green: 13, Yellow: 26, Blue: 39).
- **Yard Extraction Logic:** Asserts that token progress remains $-1$ for any roll between $1$ and $5$, and transitions to $0$ if and only if the roll is $6$.
- **Blockade Navigation:** Asserts that when two opponent tokens occupy cell $15$, a token at cell $12$ rolling a $4$ is rejected with `GameRuleError('INVALID_MOVE')`.
- **Three Consecutive Sixes Rule:** Asserts that rolling a six three times consecutively emits a `turn_changed` event and forfeits the turn without advancing any token.
- **Exact Home Finish:** Asserts that a token at progress $54$ rolling a $3$ cannot move because $54 + 3 = 57 > 56$.

## **8.3 Authentication & Session End-to-End Testing**

The test file `auth.e2e.test.ts` validates the entire identity lifecycle:
- Asserts that duplicate registrations with identical emails fail with HTTP 409 Conflict.
- Asserts that login responses set HttpOnly cookies with `SameSite=Lax` and correct expiration headers.
- Asserts that presenting an expired or malformed access token returns HTTP 401 Unauthorized.
- **Token Reuse Attack Simulation:** Asserts that refreshing a session, capturing the old refresh token, and replaying it triggers automatic session revocation, invalidating all associated user tokens.

## **8.4 Room Lifecycle & Concurrency Simulation Testing**

The test file `room.e2e.test.ts` verifies distributed multiplayer coordination:
- **Seating Allocations:** Asserts that four players joining sequentially receive distinct, non-overlapping colors in proper clockwise order.
- **CAS Concurrency Simulation:** Simulates two concurrent HTTP requests attempting to roll the die with identical `expectedRevision = 3`. Asserts that exactly one request returns HTTP 200 OK while the concurrent request returns HTTP 409 Conflict, proving that game state is never corrupted.
- **Forfeit & Win Transitions:** Simulates a player disconnecting during active play; asserts that their tokens are forfeited and victory is awarded to the surviving player.

---

\newpage

# **CHAPTER 9: DEPLOYMENT, CONTAINERIZATION, AND DEVOPS PIPELINE**

## **9.1 Multi-Stage Docker Containerization**

To ensure environment parity across development, testing, and production, the entire backend is packaged using **Multi-Stage Dockerfiles**.

```dockerfile
# Multi-stage production build for Node.js TypeScript API
FROM node:22-alpine AS builder
WORKDIR /app
COPY package*.json tsconfig.json ./
RUN npm ci
COPY src/ ./src/
RUN npm run build

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
COPY package*.json ./
RUN npm ci --omit=dev
COPY --from=builder /app/dist ./dist
USER node
EXPOSE 10000
CMD ["node", "dist/server.js"]
```

### Architectural Benefits of Multi-Stage Builds:
1. **Minimal Image Footprint:** Build tools, TypeScript compilers, and dev-dependencies are discarded in the final image, reducing image size from over 600 MB to less than 120 MB.
2. **Security Hardening:** The production container runs under the unprivileged `node` user account rather than root, minimizing security exposure in the event of a container breakout.

## **9.2 Docker Compose Multi-Container Orchestration**

The production environment is orchestrated via **Docker Compose** (`docker-compose.yml`), managing four isolated services:
1. `backend`: Scalable Node.js API and WebSocket instances.
2. `redis`: High-performance in-memory key-value store with AOF persistence enabled.
3. `mongo`: MongoDB database instance with persistent volume mounts.
4. `nginx`: Public-facing reverse proxy and SSL termination gateway.

```
+---------------------------------------------------------------------------------------+
|                                      FIGURE 9.1                                       |
|                    PRODUCTION DOCKER COMPOSE TOPOLOGY                                 |
+---------------------------------------------------------------------------------------+

                     [ Public Internet Traffic ]
                                 |
                                 v
          +---------------------------------------------+
          |         Nginx Gateway (Port 80/443)         |
          +---------------------------------------------+
                                 |
        +------------------------+------------------------+
        | Private Bridge Network                          |
        v                                                 v
+-------------------------------+             +-----------------------+
|   Node.js Backend Service     |             |  Static Client SPA    |
|   (Port 10000 - Internal)     |             +-----------------------+
+-------------------------------+
        |               |
        v               v
+---------------+ +---------------+
|  Redis Store  | | MongoDB Store |
|  (Port 6379)  | | (Port 27017)  |
+---------------+ +---------------+
```

## **9.3 Nginx Reverse Proxy, SSL/TLS Termination, and WebSocket Upgrades**

Nginx acts as the single public entry point, isolating internal database and Redis ports from the public internet.

### Upstream Proxy Configuration
```nginx
# WebSocket and REST API Reverse Proxy Configuration
upstream backend_nodes {
    server backend:10000;
    keepalive 32;
}

server {
    listen 443 ssl http2;
    server_name dicey.example.com;

    ssl_certificate /etc/letsencrypt/live/dicey/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/dicey/privkey.pem;

    # RESTful API routing
    location /api/v1/ {
        proxy_pass http://backend_nodes;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    # WebSocket Upgrade routing
    location /realtime {
        proxy_pass http://backend_nodes;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_read_timeout 90s;
        proxy_send_timeout 90s;
    }
}
```

## **9.4 Environment Configuration and Secret Isolation**

System configuration follows the **Twelve-Factor App methodology**. All sensitive credentials, encryption keys, and connection strings are injected via environment variables:
- `MONGO_URI`: Authenticated connection string to MongoDB replica set.
- `REDIS_URL`: Authenticated connection string to Redis store.
- `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET`: 256-bit high-entropy cryptographic signing keys.
- `CLIENT_URL`: Explicit allowed origin for CORS and SameSite cookie verification.
- `NODE_ENV`: Set to `production` to activate compiler optimizations, cookie secure flags, and error shielding.

---

\newpage

# **CHAPTER 10: CONCLUSION, LIMITATIONS, AND FUTURE SCOPE**

## **10.1 Key Learnings and Achievements of Summer Training**

The design and implementation of the backend infrastructure for **Project Dicey** provided comprehensive, real-world engineering experience in high-concurrency distributed systems. Key technical milestones achieved during this training under the guidance of **Dr. Bharat Bhushan Sagar** at **Harcourt Butler Technical University (HBTU)** include:
1. **Architectural Mastery of Server-Authoritative Systems:** Successfully demonstrated that treating client terminals as completely untrusted rendering engines eliminates game tampering and maintains total state integrity.
2. **Distributed Concurrency Control:** Implemented an enterprise-grade optimistic locking mechanism using atomic Redis Lua Compare-And-Set scripts, successfully resolving race conditions under concurrent workloads.
3. **Dual-Store Architectural Resilience:** Implemented the Transactional Outbox Pattern to maintain eventual consistency between ephemeral in-memory Redis state and durable MongoDB records.
4. **Autonomous Background Workers:** Engineered autonomous background workers utilizing Redis Sorted Sets to manage turn expirations and auto-play logic without reliance on external cron schedulers or client heartbeats.
5. **Defense-in-Depth Cryptographic Engineering:** Hardened identity sessions using HttpOnly cookie delivery, single-use refresh token rotation with reuse detection, and one-time SHA-256 hashed WebSocket tickets.

## **10.2 Architectural Limitations**

While the V1 architecture meets all primary performance and security requirements, certain distributed design limitations exist:
1. **Single-Node Redis Dependency:** Active room state and turn deadlines reside within a single Redis master instance. Although Redis persistence (AOF/RDB) is enabled, hardware failure on the primary Redis node would disrupt active matches until failover occurs.
2. **Ephemeral Active Room Horizon:** Active and in-progress game states expire after 24 hours. Resuming a match across days or weeks is currently not supported by the V1 data model.
3. **Turn Timeout Autonomous Worker Polling:** The background turn timeout worker currently polls the Redis sorted set every 1,000 milliseconds. Under massive horizontal scale (e.g., 500,000 active rooms), a Redis Keyspace Notification or distributed scheduler approach would be more optimal.

## **10.3 Future Research and Engineering Roadmap**

Future iterations of Project Dicey will explore several advanced engineering frontiers:
1. **Redis Cluster and Raft Sharding:** Distributing active room documents across a multi-master Redis Cluster with Raft consensus, enabling horizontal scaling to millions of concurrent players.
2. **Automated Matchmaking and Elo Rating Engine:** Implementing an automated matchmaking queue based on the Glicko-2 or Elo rating algorithm to pair players dynamically based on historical skill levels.
3. **Artificial Intelligence Bot Integration:** Designing autonomous heuristic or reinforcement-learning AI bots capable of filling empty seats in rooms when players disconnect or when solo practice matches are requested.
4. **Cross-Region Edge Gateway Deployment:** Deploying WebSocket proxy gateways at edge points of presence (PoP) closer to users, using geo-routed DNS to minimize packet latency.

---

\newpage

# **REFERENCES AND BIBLIOGRAPHY**

1. **Berners-Lee, T., Fielding, R., & Masinter, L.** (2005). *Uniform Resource Identifier (URI): Generic Syntax*. RFC 3986, Internet Engineering Task Force (IETF).
2. **Fette, I., & Melnikov, A.** (2011). *The WebSocket Protocol*. RFC 6455, Internet Engineering Task Force (IETF).
3. **Fielding, R. T.** (2000). *Architectural Styles and the Design of Network-based Software Architectures*. Doctoral dissertation, University of California, Irvine.
4. **Jones, M., Bradley, J., & Sakimura, N.** (2015). *JSON Web Token (JWT)*. RFC 7519, Internet Engineering Task Force (IETF).
5. **Kleppmann, M.** (2017). *Designing Data-Intensive Applications: The Big Ideas Behind Reliable, Scalable, and Maintainable Systems*. O'Reilly Media, Sebastopol, CA.
6. **Newman, S.** (2021). *Building Microservices: Designing Fine-Grained Systems (2nd Edition)*. O'Reilly Media.
7. **Node.js Documentation.** (2026). *Node.js v22 LTS Asynchronous Event Loop & Crypto Module Documentation*. Available online: https://nodejs.org/docs/
8. **Redis Documentation.** (2026). *Redis Programmability: Atomicity with Lua Scripts and Data Structures*. Available online: https://redis.io/docs/interact/programmability/lua-scripts/
9. **MongoDB Inc.** (2026). *MongoDB Manual: Replica Sets, Indexes, and ACID Transactions*. Available online: https://www.mongodb.com/docs/manual/
10. **Open Web Application Security Project (OWASP).** (2025). *OWASP Top 10 Web Application Security Risks*. Available online: https://owasp.org/www-project-top-ten/
11. **Provos, N., & Mazières, D.** (1999). *A Future-Adaptable Password Scheme*. Proceedings of the FREENIX Track: 1999 USENIX Annual Technical Conference, Monterey, CA.
12. **Richardson, C.** (2018). *Microservices Patterns: With Examples in Java and the Transactional Outbox Pattern*. Manning Publications.
