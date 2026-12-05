import type { AreaInfo } from "../data";

interface Props {
  areas: AreaInfo[];
  selected: string;
  onSelect: (id: string) => void;
}

export function AreaPicker({ areas, selected, onSelect }: Props) {
  if (areas.length < 2) return null;
  return (
    <label className="area-picker">
      <span className="visually-hidden">Zona</span>
      <select value={selected} onChange={(event) => onSelect(event.target.value)}>
        {areas.map((area) => (
          <option key={area.id} value={area.id}>
            {area.name} · {area.place}
          </option>
        ))}
      </select>
    </label>
  );
}
