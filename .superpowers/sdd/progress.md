# Auth login slice — progress ledger

Branch: task/login-endpoint
Mode: build-now / test+lint deferred to Phase B (per user instruction)

## Phase A — implementation (no lint/tests)
- [ ] T1 Docker Postgres
- [ ] T2 Prisma bootstrap (schema + migration + PrismaService)
- [ ] T3 Seed
- [ ] T4 CryptoService (impl only)
- [ ] T5 Auth types + TokenService (impl only)
- [ ] T6 Common decorators + error filter (impl only)
- [ ] T7 SessionService (impl only)
- [ ] T8 JwtAccessStrategy + JwtAccessGuard
- [ ] T9 DTOs + AuthService
- [ ] T10 Controller + module + main.ts wiring
- [ ] A-verify: build + boot + curl login  → USER CONFIRMS BEHAVIOR

## Phase B — after user confirmation
- [ ] Unit specs (T4,5,6,7,9) + e2e (T11)
- [ ] npm test + test:e2e green
- [ ] lint clean
- [ ] final whole-branch review + finish branch
