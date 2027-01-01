# Vidya Kunj App

Coaching ka app: login, students, batches, teachers (Phase 1) aur fees, rasid, register, Excel import (Phase 2), tests, marks, rank, PTM report, timetable (Phase 3).

Rasid par chhapne wala naam, pata aur phone: `shared/coaching.ts`

## Apne computer par chalana

Node.js 22.19 ya naya chahiye (nodejs.org).

```
npm install
npm start          # http://localhost:8787 kholo
```

Dusre terminal mein, nakli students bharne ke liye (ek hi baar):

```
npm run seed
```

Seed ke baad login ki jaankari terminal mein likhi aayegi. Sab shuru se karna ho to `.wrangler` folder hatao.

## Pehle se chal rahe app ko update karna

Nayi files purane folder par daalo, phir `npm install` aur `npm start`. Purane students ka Roll No. wahi rahega jo pehle "No." tha.

## Roll No. aur OMR

- Har student ka ek hi Roll No. hota hai, wahi OMR sheet par likha jaata hai. Khaali chhodo to agla number apne aap milta hai.
- OMR app ka server result yahan bhejta hai: `POST /api/omr/result`, `Authorization: Bearer OMR_KEY`. Bina key ke kuch nahi aata.
- Roll No. na mile, naam bilkul alag ho, ya do sheet par ek hi Roll No. ho, to ank kisi ko nahi milte. Test ke page par "OMR sheets to look at" mein dikhte hain.

## Cloudflare par chalu karna

```
npm run live
```

Yahi command database, tables, keys aur app sab bana deti hai. App badalne par bhi yahi chalao. Pehli baar ke baad `https://<app ka link>/setup` khol kar malik ka khaata banao (`SETUP_KEY` file `.live-keys.json` mein hai).

OMR app jodna: `omr-share` Worker mein Service binding `ERP` -> `vidya-kunj-app`, aur Secret `ERP_KEY` = `.live-keys.json` ka `OMR_KEY`.

## Hisaab (Phase 4)

- **Expenses:** kharch jodo, galti ho to kaaran likh kar cancel karo. Entry mitti nahi.
- **Salary:** mahine wale teacher ka vetan apne aap aata hai. Lecture wale ke liye pehle lecture ki sankhya likho. Pura ho chuka mahina purana vetan hi rakhta hai.
- **Monthly report:** us mahine mili fees - kharch - us mahine diya gaya vetan.
- **Check entries (sirf malik):** paise ki har entry, kisne ki, aur use cancel karne ya wapas laane ka button.

## Phase 5

- **Notes:** file Google Drive ya YouTube par rakho, yahan sirf link jodo. Drive mein "Anyone with the link" chuno.
- **Notices:** sabko ya chune hue batch ko. App ke andar dikhti hai, phone par ghanti nahi bajti.
- **Discipline:** record mitta nahi. Office use "settled" ya "wrong" karta hai. Student apna record dekhta hai.
- **ID card:** student ya batch ke page se. A4 par 10 card, 100% size par chhapo.
- **Online test:** Tests -> New online test. Sawaal Word/PDF/WhatsApp se ek saath paste ho jaate hain. Sirf likhe hue sawaal, photo nahi. Test band hone ke baad Publish.

## Saal bhar ka kaam

- **Naya saal:** kuch dabana nahi hai. Fees aur test apne aap chalte rehte hain. Har batch apne samay par shuru aur poora hota hai.
- **EM-16 se EM-17:** batch kholo -> Next class. Student wahi rehte hain; naam, kaksha aur fees badalti hai.
- **Course khatam:** batch kholo -> Batch finished. Galti ho to Open again, student bhi wapas aa jaate hain.
- **Student gaya / wapas aaya:** student ke page par Student left / Student is back. Beech ke mahine free rehte hain.
- **Numbers and space:** sirf Supreme ko dikhta hai. Database, photo aur rozana ki seema kitni bhari hai.

## Roz ke kaam mein madad

- **Khoj:** upar lens, ya computer par `Ctrl K`. Naam Hindi ya English mein, thodi galat spelling bhi chalegi. Roll no., mobile, poora Aadhaar bhi.
- **Sham ka nakad milan:** Rozana register ke neeche. Galat mile to phir se ginkar save karo, purani ginti log mein rehti hai. Jis din ke baad milan ho chuka, woh din band ho jata hai.
- **Excel:** Students page par jo filter laga ho, wahi chhatra file mein aate hain. Aadhaar number file mein nahi hota.
- **Naya version:** `npm run live` ke baad khule app mein upar khabar aati hai.

## Suraksha aur backup

- **Photo aur document:** Cloudflare KV mein, 1 GB tak muft, card nahi chahiye. Jagah `npm run live` khud banata hai. Backup mein photo nahi aati.
- **Roz ka backup:** Supreme -> Backup -> Connect Google Drive. Raat lagbhag 3 baje poori copy Drive mein.
- **Computer par copy:** `npm run backup` -> `backups` folder mein.
- **Backup wapas dalna:** `node scripts/db.mjs restore "2027-01-05 part 01.vkb" "2027-01-05 part 02.vkb"` pehle isi computer par aazmao. Live par: ant mein `--live`.
- **Test data hatana:** `node scripts/db.mjs clean --live`. Staff rehte hain. Batch bhi rakhne ho to: `node scripts/db.mjs clean batches --live`.
- **Supreme password bhool gaya:** `node scripts/db.mjs owner --live`.
- **Apna domain:** domain ko isi Cloudflare account mein jodo, phir `npm run domain app.example.in` aur `npm run live`.
- `.live-keys.json` ke bina purane password aur Aadhaar nahi khulte. Do surakshit jagah rakho.

## Kahan kya hai

| Folder | Kaam |
|---|---|
| `shared/rules.ts` | Har form ke niyam. Screen aur server dono yahi padhte hain |
| `worker/` | Server: login, permission, database |
| `src/` | Screens |
| `migrations/` | Database ke table |
| `tests/` | `npm test` |

## Zaroori

- `.dev.vars` aur `.live-keys.json` kabhi GitHub par mat dalna.
- `DATA_KEY` kho gayi to Aadhaar number nahi khulenge. Live wali key do surakshit jagah rakhna.
