import { currentActor } from '@/lib/auth';
import { q } from '@/lib/db';
import { loadBoard, teeFor, lineup } from '@/lib/data';

function csv(rows: unknown[][]) {
  return rows.map((r) => r.map((v) => {
    let s = v == null ? '' : v instanceof Date ? v.toISOString() : String(v);
    if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = "'" + s; // stop spreadsheet formulas
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }).join(',')).join('\r\n');
}

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const actor = await currentActor();
  if (!actor || actor.role === 'player') return new Response('Not allowed', { status: 403 });
  const b = await loadBoard(Number((await params).id));
  const type = new URL(req.url).searchParams.get('type') ?? '';
  const name = (id: number | null) => (id ? b.byId.get(id)?.name : '');
  const pod = (id: number | null) => b.pods.find((p) => p.id === id)?.name ?? '';
  let rows: unknown[][];
  if (type === 'players') {
    rows = [['Name', 'Handicap index', 'Verified', 'Gender', 'Default tee', 'Pod', 'Check-in', 'Checked in at (UTC)', 'By'],
      ...b.players.map((p) => [p.name, p.handicap_index, p.hcp_verified, p.gender, teeFor(b.t, p)?.name, pod(p.pod_id), p.check_in, p.checked_in_at, p.checked_in_by])];
  } else if (type === 'matches') {
    rows = [['Match', 'Stage', 'Pod', 'Round', 'Player 1', 'Player 2', 'Playing hcp 1', 'Playing hcp 2', 'Scheduled', 'Status', 'Overdue', 'Winner', 'Result', 'How', 'Card received at (UTC)', 'By', 'Index 1', 'Tee 1', 'Index 2', 'Tee 2'],
      ...b.matches.map((m) => {
        const v = b.views.get(m.id)!;
        return [m.id, m.stage === 'ko' ? 'Knockout' : 'Pod', pod(m.pod_id), m.round, name(m.p1_id), name(m.p2_id), v.ph.p1, v.ph.p2, m.scheduled_at, v.label, v.overdue, name(m.winner_id), m.result_text, m.result_type, m.card_received_at, m.card_received_by,
          ...[m.p1_id, m.p2_id].flatMap((id) => {
            const e = m.entries.find((x) => x.player_id === id);
            return [e?.handicap_index, b.t.course.tees.find((x) => x.id === e?.tee_id)?.name];
          })];
      })];
  } else if (type === 'holes') {
    rows = [['Match', 'Order', 'Hole', 'Player 1', 'Gross 1', 'Net 1', 'Player 2', 'Gross 2', 'Net 2', 'Result', 'Conceded', 'Updated by'],
      ...b.matches.flatMap((m) => b.views.get(m.id)!.rows.filter((r) => r.entry).map((r) => [
        m.id, r.seq, r.hole.n, name(m.p1_id), r.entry!.p1, r.entry!.p1 == null ? '' : r.entry!.p1 - r.s1,
        name(m.p2_id), r.entry!.p2, r.entry!.p2 == null ? '' : r.entry!.p2 - r.s2,
        r.result === 'p1' ? name(m.p1_id) : r.result === 'p2' ? name(m.p2_id) : r.result, r.entry!.conceded, r.entry!.updated_by,
      ]))];
  } else if (type === 'standings') {
    rows = [['Pod', 'Rank', 'Player', 'Played', 'Won', 'Halved', 'Lost', 'Points', 'Holes won', 'Margin', 'Last 9', 'Last 6', 'Last 3', 'Last 1', 'Tied'],
      ...b.tables.flatMap((t) => t.rows.map((r) => [t.pod.name, r.rank, name(r.id), r.played, r.won, r.halved, r.lost, r.points, r.holesWon, r.margin, ...r.countback, r.tied]))];
  } else if (type === 'audit') {
    const log = await q('select * from audit_log where tournament_id=$1 order by id', [b.t.id]);
    rows = [['At (UTC)', 'Role', 'Name', 'Action', 'Match', 'Hole', 'Old', 'New', 'Note'],
      ...log.map((l) => [l.at, l.actor_role, l.actor_name, l.action, l.match_id, l.hole, l.old_value, l.new_value, l.note])];
  } else return new Response('Unknown export', { status: 400 });
  return new Response('\uFEFF' + csv(rows), {
    headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="${b.t.slug}-${type}.csv"` },
  });
}
