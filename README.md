# Vidya Kunj App

Coaching ka app: login, students, batches, teachers (Phase 1) aur fees, rasid, register, Excel import (Phase 2).

Rasid par chhapne wala naam, pata aur phone: `shared/coaching.ts`

## Apne computer par chalana

Node.js 22.19 ya naya chahiye (nodejs.org).

```
npm install
npm run keys       # ek baar: is computer ki keys banata hai
npm start          # http://localhost:8787 kholo
```

Dusre terminal mein, nakli students bharne ke liye (ek hi baar):

```
npm run seed
```

Seed ke baad login ki jaankari terminal mein likhi aayegi. Sab shuru se karna ho to `.wrangler` folder hatao.

## Kahan kya hai

| Folder | Kaam |
|---|---|
| `shared/rules.ts` | Har form ke niyam. Screen aur server dono yahi padhte hain |
| `worker/` | Server: login, permission, database |
| `src/` | Screens |
| `migrations/` | Database ke table |
| `tests/` | `npm test` |

## Zaroori

- `.dev.vars` kabhi GitHub par mat dalna.
- `DATA_KEY` kho gayi to Aadhaar number nahi khulenge. Live wali key do surakshit jagah rakhna.
