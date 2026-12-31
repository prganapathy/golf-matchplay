import { currentActor } from '@/lib/auth';
import { saveHole, ScoreConflict } from '@/lib/service';
import { UserError } from '@/lib/errors';

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const actor = await currentActor();
  if (!actor) return Response.json({ error: 'Please sign in again.' }, { status: 401 });
  if (!req.headers.get('content-type')?.startsWith('application/json'))
    return Response.json({ error: 'Bad request.' }, { status: 415 });
  try {
    const body = await req.json();
    await saveHole(Number((await params).id), actor, {
      seq: body.seq, field: body.field, value: body.value ?? null, confirm: body.confirm,
    });
    return Response.json({ ok: true });
  } catch (e) {
    if (e instanceof ScoreConflict) return Response.json({ error: e.message, token: e.token }, { status: 409 });
    if (e instanceof UserError) return Response.json({ error: e.message }, { status: 409 });
    throw e;
  }
}
