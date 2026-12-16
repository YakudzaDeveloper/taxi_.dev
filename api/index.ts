// Vercel serverless funksiyasi: barcha /api/* so'rovlari shu yerga keladi (vercel.json → rewrites)
import { app } from '../server/app.js';

const handler = (req: Request) => app.fetch(req);

export const GET = handler;
export const POST = handler;
export const PUT = handler;
export const DELETE = handler;
export const OPTIONS = handler;
