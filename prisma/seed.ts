// Loads prisma/questions.json into the Question table (insert or update by number).
// Run with: npx prisma db seed
import { PrismaClient } from "@prisma/client";
import questions from "./questions.json";

const db = new PrismaClient();

async function main() {
  for (const q of questions) {
    const data = {
      category: q.category, product: q.product, text: q.text, options: q.options,
      correct: q.correct, explanation: q.explanation, points: q.points, source: q.source, active: true,
    };
    await db.question.upsert({ where: { number: q.number }, create: { number: q.number, ...data }, update: data });
  }
  console.log(`Seeded ${questions.length} questions.`);
}

main().finally(() => db.$disconnect());
