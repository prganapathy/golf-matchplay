import type { Player, Tournament } from '@/lib/data';
import { eligibleTees } from '@/lib/tees';
import { chooseTee } from '@/app/actions';
import { ConfirmButton } from '@/components/client';

export function TeeChoice({ t, player, back }: { t: Tournament; player: Player; back: string }) {
  const tees = eligibleTees(t.start_date, player, t.course.tees);
  if (!tees.length) return <p className="flash bad">You are not eligible for any tee yet. Please ask the tournament desk.</p>;
  return (
    <form action={chooseTee} className="stack panel">
      <input type="hidden" name="back" value={back} />
      <strong>Confirm your tee before you play</strong>
      {tees.map((tee, i) => (
        <label className="check" key={tee.id}>
          <input type="radio" name="tee" value={tee.id} defaultChecked={i === 0} />
          {tee.name} {tee.color && `(${tee.color})`} · rating {tee.rating} · slope {tee.slope}
          {tee.distance ? ` · ${tee.distance} yds` : ''}{i === 0 ? ' · default' : ''}
        </label>
      ))}
      <span className="muted tiny">This applies to the whole tournament and cannot be changed afterwards.</span>
      <ConfirmButton ask="Lock this tee for the whole tournament?">Confirm tee</ConfirmButton>
    </form>
  );
}
