# BML Product Champion

A live, rapid-fire **multiple-choice quiz** on BML products for staff training.
Built with Next.js and Prisma (PostgreSQL), and deployed on Vercel.

**Refresher Training 2026 · Product Champion**

## How a game runs
1. The **facilitator** opens `/host`, picks the seconds per question and the streak bonus, then clicks **Create game** and **Presentation screen**. Drag that window to the projector and press **F** for fullscreen.
2. **Staff** scan the QR code on the screen with their phones and register with their **name, staff ID** and (optionally) **department/branch**. If someone changes phone, they re-register with the same staff ID and get their place back.
3. **15 questions in 3 rounds of 5.** Each question shows on the screen and the phones (A–D). Staff tap one answer and can't change it. A question closes when time runs out or when everyone has answered. With **Auto-advance** on, the next question opens 3 seconds later.
4. **After every 5 questions there's a review:**
   - **Overview:** % correct for each of the 5 questions, plus who earned a streak bonus.
   - **One question at a time:** the correct option is highlighted, with how many picked each option and the explanation. Below that, **who got it right** (fastest first, 🔥 for a streak bonus) and **who got it wrong** (with the letter they picked, or — for no answer). Each phone shows that person's own result.
   - **Standings:** the leaderboard after the round.
5. After round 3 the screen shows the podium and full results, which you can **download as a CSV**.

**Controls:** the buttons in the host dock, or the keyboard / a presentation clicker on either the host page or the screen: **→ / Space / PageDown** next, **← / PageUp** back, **F** fullscreen.

## Scoring
- Correct answer: the question's **Points** (10 each in the current bank).
- **Streak bonus:** every **3 correct answers in a row** (3, 6, 9, … consecutive) adds the bonus (default **+5**, set when you create the game). A wrong or missing answer resets the streak. Streaks carry across rounds.
- **Ranking:** highest points first. If points are tied, the lower total answer time across correct answers wins. Time is measured on the server, so phone clocks don't affect it.
- Correct answers are never sent to phones or screens before the review.

## Pages
| Page | Used on | Shows |
|---|---|---|
| `/host` | Facilitator laptop | The presentation, plus controls, auto-advance, full results and the CSV export |
| `/screen/<code>` | Projector or TV | The presentation only (keyboard controls work here too) |
| `/join`, `/play/<code>` | Staff phones | Registration, A–D answer buttons, a result card for each question during review, rank |

## Questions
The question bank is in `prisma/questions.json` (converted from *BML_Advanced_Product_Quiz.xlsx*). Each game uses the active questions in `number` order (15 by default, or `QUESTIONS_PER_GAME`).
On first use, an empty database loads this file automatically. After you edit the JSON, run `npm run db:seed` to update the database. You can also edit questions directly with `npm run db:studio`. Set `active` to false to retire a question.

## Deploying to Vercel
1. Import this repository into Vercel. The Next.js framework preset is detected automatically.
2. Add a Postgres database: **Vercel → Storage → Create → Prisma Postgres** (or Neon), and connect it to the project. This sets `DATABASE_URL`.
3. Optional environment variables: `HOST_PIN` (requires a PIN to create games) and `QUESTIONS_PER_GAME`.
4. Deploy. The build runs `prisma generate && prisma migrate deploy && next build`, so the tables are created automatically.

## Local development
```bash
npm install
cp .env.example .env        # set DATABASE_URL to a local or hosted Postgres
npx prisma migrate dev      # create the tables
npm run db:seed             # load the questions
npm run dev
```

## Data model (`prisma/schema.prisma`)
| Model | Holds |
|---|---|
| `Question` | Number, category, product, text, options A–D, correct letter, explanation, points, source |
| `Game` | Code, host token, phase (`lobby → question → review → standings → … → finished`), current question/review position, timer and bonus settings |
| `Player` | Name, staff ID (unique per game), department |
| `Answer` | Player's choice, whether it was correct, and response time in ms (one per player per question) |
