import type { CourseTee } from '@/lib/tees';

export function TeeFields({ tee }: { tee?: CourseTee }) {
  return (
    <>
      <label>Tee name<input name="name" required defaultValue={tee?.name} /></label>
      <label>Colour<input className="short" name="color" defaultValue={tee?.color} /></label>
      <label>Gender<select name="gender" defaultValue={tee?.gender ?? ''}><option value="">Any</option><option value="M">M</option><option value="F">F</option></select></label>
      <label>Course rating<input className="short" name="rating" type="number" step="0.1" required defaultValue={tee?.rating} /></label>
      <label>Slope<input className="short" name="slope" type="number" required defaultValue={tee?.slope} /></label>
      <label>Total yards (optional)<input className="short" name="distance" type="number" defaultValue={tee?.distance ?? ''} /></label>
    </>
  );
}
